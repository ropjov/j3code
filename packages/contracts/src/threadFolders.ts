import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import { IsoDateTime, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ProjectIconColor } from "./project.ts";
import { ThreadTag } from "./threadTags.ts";

export const THREAD_FOLDER_NAME_MAX_LENGTH = 64;

export const ThreadFolderId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(48),
  Schema.isPattern(/^[A-Za-z0-9-]+$/),
).pipe(Schema.brand("ThreadFolderId"));
export type ThreadFolderId = typeof ThreadFolderId.Type;

/** A user's folder for a project's threads. Threads name theirs with a tag, see `threadFolderTag`. */
export const ThreadFolder = Schema.Struct({
  id: ThreadFolderId,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(THREAD_FOLDER_NAME_MAX_LENGTH)),
  color: ProjectIconColor,
  orderKey: TrimmedNonEmptyString,
  /** The newest copy of a folder wins when machines that share a project differ. */
  updatedAt: IsoDateTime,
  /** Kept after a delete, so a machine that missed it does not bring the folder back. */
  deletedAt: Schema.optionalKey(IsoDateTime),
});
export type ThreadFolder = typeof ThreadFolder.Type;

const decodeThreadFolder = Schema.decodeUnknownOption(ThreadFolder);

/** Bad entries drop alone, so one unreadable folder cannot lose the others. */
export const StoredThreadFolders = Schema.Array(Schema.Unknown).pipe(
  Schema.decodeTo(
    Schema.Array(Schema.toType(ThreadFolder)),
    SchemaTransformation.transform<ReadonlyArray<ThreadFolder>, ReadonlyArray<unknown>>({
      decode: (entries) => entries.flatMap((entry) => Option.toArray(decodeThreadFolder(entry))),
      encode: (folders) => folders,
    }),
  ),
);

const THREAD_FOLDER_TAG_PREFIX = "folder:";

export const threadFolderTag = (folderId: ThreadFolderId): ThreadTag =>
  ThreadTag.make(`${THREAD_FOLDER_TAG_PREFIX}${folderId}`);

const isThreadFolderTag = (tag: string): boolean => tag.startsWith(THREAD_FOLDER_TAG_PREFIX);

/** The newest folder tag: a move adds its tag before it removes the old one. */
export function threadFolderIdOf(tags: ReadonlyArray<string> | undefined): ThreadFolderId | null {
  const tag = tags?.findLast(isThreadFolderTag);
  return tag === undefined ? null : (tag.slice(THREAD_FOLDER_TAG_PREFIX.length) as ThreadFolderId);
}

/** What moves a thread into a folder, or out of every folder. Empty when it is already there. */
export function threadFolderTagChanges(
  tags: ReadonlyArray<string> | undefined,
  folderId: ThreadFolderId | null,
): ReadonlyArray<{ readonly tag: ThreadTag; readonly tagged: boolean }> {
  const target = folderId === null ? null : threadFolderTag(folderId);
  const current = (tags ?? []).filter(isThreadFolderTag);
  return [
    ...(target === null || current.includes(target) ? [] : [{ tag: target, tagged: true }]),
    ...current
      .filter((tag) => tag !== target)
      .map((tag) => ({ tag: ThreadTag.make(tag), tagged: false })),
  ];
}
