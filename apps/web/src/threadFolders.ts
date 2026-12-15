import type { EnvironmentServerConfig } from "@t3tools/client-runtime/connection";
import {
  type EnvironmentId,
  type ProjectIconColor,
  type ProjectId,
  type ServerSettingsPatch,
  type ThreadFolder,
  ThreadFolderId,
  threadFolderIdOf,
  threadFolderTag,
} from "@t3tools/contracts";
import type { OlderSettledScope } from "@t3tools/client-runtime/state/threads";
import { planPinnedReorder } from "@t3tools/client-runtime/state/thread-sort";
import { pinOrderKeyBetween } from "@t3tools/shared/pinOrderKey";
import { liveThreadFolders, mergeThreadFolders } from "@t3tools/shared/threadFolders";

import { PROJECT_ICON_COLORS } from "./projectIconColors";
import { randomUUID } from "./lib/utils";

/** One checkout of a project; a project shared by several machines has one per machine. */
export interface ThreadFolderMember {
  readonly environmentId: EnvironmentId;
  readonly id: ProjectId;
}

type ServerConfigs = ReadonlyMap<
  EnvironmentId,
  Pick<EnvironmentServerConfig, "settings" | "environment">
>;

export interface ThreadFolderWrite {
  readonly environmentId: EnvironmentId;
  readonly patch: ServerSettingsPatch;
}

export const supportsThreadFolders = (serverConfigs: ServerConfigs, environmentId: EnvironmentId) =>
  serverConfigs.get(environmentId)?.environment.capabilities.threadFolders === true;

const storedFolders = (member: ThreadFolderMember, serverConfigs: ServerConfigs) =>
  supportsThreadFolders(serverConfigs, member.environmentId)
    ? serverConfigs.get(member.environmentId)?.settings.projectSettingsOverrides[member.id]
        ?.threadFolders
    : undefined;

const allFolders = (members: ReadonlyArray<ThreadFolderMember>, serverConfigs: ServerConfigs) =>
  mergeThreadFolders(members.map((member) => storedFolders(member, serverConfigs)));

/** A project's folders, in order, as all of its machines together have them. */
export function readThreadFolders(
  members: ReadonlyArray<ThreadFolderMember>,
  serverConfigs: ServerConfigs,
): ReadonlyArray<ThreadFolder> {
  return liveThreadFolders(allFolders(members, serverConfigs));
}

export function findThreadFolder(
  tags: ReadonlyArray<string> | undefined,
  folders: ReadonlyArray<ThreadFolder>,
): ThreadFolder | null {
  const folderId = threadFolderIdOf(tags);
  return folderId === null ? null : (folders.find(({ id }) => id === folderId) ?? null);
}

/**
 * The settings patches that save `changed`, one per environment. Each carries the whole merged
 * list, so a machine that missed an earlier edit catches up.
 */
export function planThreadFolderWrites(
  members: ReadonlyArray<ThreadFolderMember>,
  serverConfigs: ServerConfigs,
  changed: ReadonlyArray<ThreadFolder>,
): ReadonlyArray<ThreadFolderWrite> {
  const threadFolders = mergeThreadFolders([allFolders(members, serverConfigs), changed]);
  const writes = new Map<EnvironmentId, ThreadFolderWrite>();
  for (const member of members) {
    const settings = serverConfigs.get(member.environmentId)?.settings;
    if (settings === undefined) continue;
    writes.set(member.environmentId, {
      environmentId: member.environmentId,
      patch: {
        projectSettingsOverrides: {
          ...writes.get(member.environmentId)?.patch.projectSettingsOverrides,
          [member.id]: { ...settings.projectSettingsOverrides[member.id], threadFolders },
        },
      },
    });
  }
  return [...writes.values()];
}

/** Where a folder's older settled threads load from: the project's checkouts, by its tag. */
export function threadFolderSettledScopes(
  members: ReadonlyArray<ThreadFolderMember>,
  serverConfigs: ServerConfigs,
  folderId: ThreadFolderId,
): ReadonlyArray<OlderSettledScope> {
  const projectIds = new Map<EnvironmentId, ProjectId[]>();
  for (const { environmentId, id } of members) {
    if (!supportsThreadFolders(serverConfigs, environmentId)) continue;
    projectIds.set(environmentId, [...(projectIds.get(environmentId) ?? []), id]);
  }
  return [...projectIds].map(([environmentId, ids]) => ({
    environmentId,
    projectIds: ids,
    tag: threadFolderTag(folderId),
  }));
}

/** Later than the copy it replaces, even when that came from a machine whose clock runs ahead. */
function changedAt(previous: ThreadFolder | null, now: number): string {
  const floor = previous === null ? 0 : Date.parse(previous.updatedAt) + 1;
  return new Date(Math.max(now, floor)).toISOString();
}

export function newThreadFolder(
  folders: ReadonlyArray<ThreadFolder>,
  input: { readonly name: string; readonly color: ProjectIconColor },
  now = Date.now(),
): ThreadFolder {
  return {
    id: ThreadFolderId.make(randomUUID()),
    name: input.name,
    color: input.color,
    orderKey: pinOrderKeyBetween(folders.at(-1)?.orderKey ?? null, null) ?? "n",
    updatedAt: changedAt(null, now),
  };
}

export const editThreadFolder = (
  folder: ThreadFolder,
  fields: Partial<Pick<ThreadFolder, "name" | "color" | "orderKey">>,
  now = Date.now(),
): ThreadFolder => ({ ...folder, ...fields, updatedAt: changedAt(folder, now) });

export function deleteThreadFolder(folder: ThreadFolder, now = Date.now()): ThreadFolder {
  const deletedAt = changedAt(folder, now);
  return { ...folder, updatedAt: deletedAt, deletedAt };
}

/** The folders to save so `folderId` moves one place; empty at either end. */
export function moveThreadFolder(
  folders: ReadonlyArray<ThreadFolder>,
  folderId: ThreadFolderId,
  direction: "up" | "down",
  now = Date.now(),
): ReadonlyArray<ThreadFolder> {
  const from = folders.findIndex(({ id }) => id === folderId);
  const to = direction === "up" ? from - 1 : from + 1;
  const moved = folders[from];
  if (moved === undefined || folders[to] === undefined) return [];
  const keyById = new Map(
    planPinnedReorder({
      orderedIds: folders
        .toSpliced(from, 1)
        .toSpliced(to, 0, moved)
        .map(({ id }) => id),
      keysById: new Map(folders.map(({ id, orderKey }) => [id, orderKey])),
      movedId: folderId,
    }).map(({ id, orderKey }) => [id, orderKey]),
  );
  return folders.flatMap((folder) => {
    const orderKey = keyById.get(folder.id);
    return orderKey === undefined ? [] : [editThreadFolder(folder, { orderKey }, now)];
  });
}

/** A color no folder in the list has yet, else the first. */
export function nextThreadFolderColor(folders: ReadonlyArray<ThreadFolder>): ProjectIconColor {
  const used = new Set(folders.map(({ color }) => color));
  const colors = PROJECT_ICON_COLORS.map(({ value }) => value).filter((color) => color !== "gray");
  return colors.find((color) => !used.has(color)) ?? colors[0]!;
}
