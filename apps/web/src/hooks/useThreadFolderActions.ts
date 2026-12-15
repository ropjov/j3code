import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  AuthSettingsWriteScope,
  type EnvironmentId,
  type ProjectIconColor,
  type ScopedThreadRef,
  type ThreadFolder,
  type ThreadFolderId,
  threadFolderTagChanges,
} from "@t3tools/contracts";
import { msg } from "gt-react";

import { openThreadFolderDialog } from "../components/threadFolderDialogState";
import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { m } from "../i18n/messages";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readThreadShell } from "../state/entities";
import { readEnvironment } from "../state/environments";
import { environmentServerConfigsAtom, serverEnvironment } from "../state/server";
import { readEnvironmentScope } from "../state/session";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import {
  deleteThreadFolder,
  editThreadFolder,
  findThreadFolder,
  moveThreadFolder,
  newThreadFolder,
  nextThreadFolderColor,
  planThreadFolderWrites,
  readThreadFolders,
  supportsThreadFolders,
  type ThreadFolderMember,
} from "../threadFolders";
import { getClientSettings } from "./useSettings";

function failureToast(title: string, result: AtomCommandResult<unknown, unknown>) {
  if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description:
        thrownErrorMessage(squashAtomCommandFailure(result), m) ?? m(msg("An error occurred.")),
    }),
  );
}

const readServerConfigs = () => appAtomRegistry.get(environmentServerConfigsAtom);

/** Whether this client can save folders on the member's machine now. */
function canSaveFolders({ environmentId }: ThreadFolderMember): boolean {
  return (
    supportsThreadFolders(readServerConfigs(), environmentId) &&
    readEnvironment(environmentId)?.connection.phase === "connected" &&
    readEnvironmentScope(environmentId, AuthSettingsWriteScope)
  );
}

export const canEditThreadFolders = (members: ReadonlyArray<ThreadFolderMember>): boolean =>
  members.some(canSaveFolders);

/** Whether this client can move the environment's threads between folders now. */
export const canFileThreads = (environmentId: EnvironmentId): boolean =>
  supportsThreadFolders(readServerConfigs(), environmentId) &&
  readEnvironmentScope(environmentId, AuthOrchestrationOperateScope);

export interface ThreadFolderMenu {
  readonly folders: ReadonlyArray<ThreadFolder>;
  /** Undefined when the threads are in different folders. */
  readonly currentId: ThreadFolderId | null | undefined;
  readonly canCreate: boolean;
}

/** The "Move to folder" choices for threads of one project, or null when there are none. */
export function readThreadFolderMenu(
  members: ReadonlyArray<ThreadFolderMember>,
  threads: ReadonlyArray<ScopedThreadRef>,
): ThreadFolderMenu | null {
  // The grouped sidebar shows no folders, so moving a thread into one would change nothing there.
  if (getClientSettings().boringSidebarEnabled) return null;
  if (members.length === 0 || !threads.every((ref) => canFileThreads(ref.environmentId))) {
    return null;
  }
  const folders = readThreadFolders(members, readServerConfigs());
  const canCreate = canEditThreadFolders(members);
  if (folders.length === 0 && !canCreate) return null;
  const ids = new Set(
    threads.map((ref) => findThreadFolder(readThreadShell(ref)?.source.tags, folders)?.id ?? null),
  );
  return { folders, canCreate, currentId: ids.size === 1 ? [...ids][0] : undefined };
}

export function useThreadFolderActions() {
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
  });
  const setTag = useOrchestrationCommand(threadEnvironment.setTag, { reportFailure: false });

  /** Saves on every reachable machine; one that is offline catches up with the next edit. */
  const save = async (
    members: ReadonlyArray<ThreadFolderMember>,
    changed: ReadonlyArray<ThreadFolder>,
  ): Promise<boolean> => {
    if (changed.length === 0) return true;
    const writable = members.filter(canSaveFolders);
    if (writable.length === 0) {
      toastManager.add({
        type: "error",
        title: m(msg("Could not save folders")),
        description: m(
          msg("Connect this project's machine, or update its T3 Code server, and try again."),
        ),
      });
      return false;
    }
    const wanted = new Set(writable.map(({ environmentId }) => environmentId));
    const writes = planThreadFolderWrites(members, readServerConfigs(), changed).filter(
      ({ environmentId }) => wanted.has(environmentId),
    );
    const results = await Promise.all(
      writes.map(({ environmentId, patch }) => updateSettings({ environmentId, input: { patch } })),
    );
    for (const result of results) failureToast(m(msg("Could not save folders")), result);
    return results.some((result) => result._tag === "Success");
  };

  const current = (members: ReadonlyArray<ThreadFolderMember>) =>
    readThreadFolders(members, readServerConfigs());

  const fileThreads = async (
    threads: ReadonlyArray<ScopedThreadRef>,
    folderId: ThreadFolderId | null,
  ): Promise<boolean> => {
    const results = await Promise.all(
      threads.map(async (ref) => {
        for (const change of threadFolderTagChanges(readThreadShell(ref)?.source.tags, folderId)) {
          const result = await setTag({
            environmentId: ref.environmentId,
            input: { threadId: ref.threadId, ...change },
          });
          if (result._tag === "Failure") return result;
        }
        return null;
      }),
    );
    const failure = results.find((result) => result !== null);
    if (failure) failureToast(m(msg("Could not move to folder")), failure);
    return failure === undefined;
  };

  return {
    /** Moves threads into a folder of their project, or out of every folder. */
    fileThreads,
    /** Runs a pick from the "Move to folder" menu. */
    runFolderPick: (
      pick: string,
      target: {
        readonly projectName: string;
        readonly members: ReadonlyArray<ThreadFolderMember>;
        readonly threads: ReadonlyArray<ScopedThreadRef>;
      },
    ) => {
      if (pick === "new") {
        openThreadFolderDialog({
          ...target,
          folder: null,
          color: nextThreadFolderColor(current(target.members)),
        });
        return;
      }
      const folder = current(target.members).find(({ id }) => id === pick);
      if (pick === "none" || folder !== undefined) {
        void fileThreads(target.threads, folder?.id ?? null);
      }
    },
    createFolder: async (
      members: ReadonlyArray<ThreadFolderMember>,
      input: { readonly name: string; readonly color: ProjectIconColor },
    ): Promise<ThreadFolder | null> => {
      const folder = newThreadFolder(current(members), input);
      return (await save(members, [folder])) ? folder : null;
    },
    editFolder: (
      members: ReadonlyArray<ThreadFolderMember>,
      folder: ThreadFolder,
      fields: { readonly name: string; readonly color: ProjectIconColor },
    ) => save(members, [editThreadFolder(folder, fields)]),
    deleteFolder: (members: ReadonlyArray<ThreadFolderMember>, folder: ThreadFolder) =>
      save(members, [deleteThreadFolder(folder)]),
    moveFolder: (
      members: ReadonlyArray<ThreadFolderMember>,
      folderId: ThreadFolderId,
      direction: "up" | "down",
    ) => save(members, moveThreadFolder(current(members), folderId, direction)),
  };
}
