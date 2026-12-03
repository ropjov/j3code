import type { ThreadFolder, ThreadFolderId } from "@t3tools/contracts";

/**
 * One list from the copies several machines or clients hold: each folder's newest change wins,
 * deletes included. Ties keep the larger JSON, so every machine settles on the same copy.
 */
export function mergeThreadFolders(
  lists: ReadonlyArray<ReadonlyArray<ThreadFolder> | undefined>,
): ReadonlyArray<ThreadFolder> {
  const byId = new Map<ThreadFolderId, ThreadFolder>();
  for (const list of lists) {
    for (const folder of list ?? []) {
      const current = byId.get(folder.id);
      if (current === undefined || isNewer(folder, current)) byId.set(folder.id, folder);
    }
  }
  return [...byId.values()].sort(
    (left, right) => compare(left.orderKey, right.orderKey) || compare(left.id, right.id),
  );
}

export const liveThreadFolders = (
  folders: ReadonlyArray<ThreadFolder>,
): ReadonlyArray<ThreadFolder> => folders.filter((folder) => folder.deletedAt === undefined);

function isNewer(candidate: ThreadFolder, current: ThreadFolder): boolean {
  const order = Date.parse(candidate.updatedAt) - Date.parse(current.updatedAt);
  return order === 0 ? compare(stableJson(candidate), stableJson(current)) > 0 : order > 0;
}

const stableJson = (folder: ThreadFolder) =>
  JSON.stringify([folder.name, folder.color, folder.orderKey, folder.deletedAt ?? null]);

const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);
