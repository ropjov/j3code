import type { ProjectIconColor, ScopedThreadRef, ThreadFolder } from "@t3tools/contracts";
import { create } from "zustand";

import type { ThreadFolderMember } from "../threadFolders";

export interface ThreadFolderDialogRequest {
  readonly projectName: string;
  readonly members: ReadonlyArray<ThreadFolderMember>;
  readonly color: ProjectIconColor;
  /** The folder to edit; null makes a new one. */
  readonly folder: ThreadFolder | null;
  /** Threads a new folder starts with. */
  readonly threads: ReadonlyArray<ScopedThreadRef>;
}

const useRequest = create<{ request: ThreadFolderDialogRequest | null }>(() => ({ request: null }));

export const useThreadFolderDialogRequest = () => useRequest((state) => state.request);

export function openThreadFolderDialog(request: ThreadFolderDialogRequest) {
  useRequest.setState({ request });
}

export const closeThreadFolderDialog = () => useRequest.setState({ request: null });
