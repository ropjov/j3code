import type { ThreadFolderId, ThreadId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { getLocalStorageItem, setLocalStorageItem } from "./hooks/useLocalStorage";

// Discarded drafts leave their entry behind; the newest few are all that can still be sent soon.
const MAX_ENTRIES = 50;
const STORAGE_KEY = "t3code:draft-thread-folders:v1";
const DraftThreadFolders = Schema.Record(Schema.String, Schema.String);

const read = (): Record<string, string> => {
  try {
    return { ...getLocalStorageItem(STORAGE_KEY, DraftThreadFolders) };
  } catch {
    return {};
  }
};

/** The folder a draft's thread goes into once it is sent; null for none. */
export function setDraftThreadFolder(threadId: ThreadId, folderId: ThreadFolderId | null) {
  const { [threadId]: current, ...others } = read();
  if ((current ?? null) === folderId) return;
  setLocalStorageItem(
    STORAGE_KEY,
    Object.fromEntries(
      [
        ...Object.entries(others),
        ...(folderId === null ? [] : [[threadId, folderId] as const]),
      ].slice(-MAX_ENTRIES),
    ),
    DraftThreadFolders,
  );
}

/** Takes the draft's folder, so a thread is filed once. */
export function takeDraftThreadFolder(threadId: ThreadId): ThreadFolderId | null {
  const folderId = (read()[threadId] ?? null) as ThreadFolderId | null;
  if (folderId !== null) setDraftThreadFolder(threadId, null);
  return folderId;
}
