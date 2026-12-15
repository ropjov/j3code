import {
  StoredThreadFolders,
  ThreadFolderId,
  threadFolderIdOf,
  threadFolderTag,
  threadFolderTagChanges,
  type ThreadFolder,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { liveThreadFolders, mergeThreadFolders } from "./threadFolders.ts";

const folder = (id: string, fields: Partial<ThreadFolder> = {}): ThreadFolder => ({
  id: ThreadFolderId.make(id),
  name: id,
  color: "blue",
  orderKey: "n",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...fields,
});
const a = ThreadFolderId.make("a");
const b = ThreadFolderId.make("b");

describe("mergeThreadFolders", () => {
  it("keeps each folder's newest change, deletes included, in any order", () => {
    const oldCopy = [folder("a", { name: "Old" }), folder("b")];
    const newCopy = [
      folder("a", { name: "New", updatedAt: "2026-12-02T00:00:00.000Z" }),
      folder("b", {
        updatedAt: "2026-12-02T00:00:00.000Z",
        deletedAt: "2026-12-02T00:00:00.000Z",
      }),
      folder("c", { orderKey: "b" }),
    ];
    const merged = mergeThreadFolders([oldCopy, newCopy]);
    expect(merged).toEqual(mergeThreadFolders([newCopy, undefined, oldCopy]));
    expect(liveThreadFolders(merged).map(({ name }) => name)).toEqual(["c", "New"]);
  });

  it("settles a tie the same way on every machine", () => {
    const left = [folder("a", { name: "Left" })];
    const right = [folder("a", { name: "Right" })];
    expect(mergeThreadFolders([left, right])).toEqual(mergeThreadFolders([right, left]));
  });
});

describe("stored thread folders", () => {
  it("drops an unreadable folder and keeps the rest", () => {
    const decode = Schema.decodeUnknownSync(StoredThreadFolders);
    expect(
      decode([folder("a"), { id: "b" }, "junk", folder("c", { color: "nope" as never })]),
    ).toEqual([folder("a")]);
  });
});

describe("threadFolderTagChanges", () => {
  it.each([
    ["files", ["keep"], a, [{ tag: "folder:a", tagged: true }]],
    [
      "moves, adding before removing",
      ["folder:a", "keep"],
      b,
      [
        { tag: "folder:b", tagged: true },
        { tag: "folder:a", tagged: false },
      ],
    ],
    ["unfiles", ["folder:a", "keep"], null, [{ tag: "folder:a", tagged: false }]],
    ["clears a leftover", ["folder:b", "folder:a"], b, [{ tag: "folder:a", tagged: false }]],
    ["does nothing when already there", ["folder:a"], a, []],
  ] as const)("%s", (_name, tags, folderId, expected) => {
    expect(threadFolderTagChanges(tags, folderId)).toEqual(expected);
  });

  it("shows the destination while a move is half done", () => {
    expect(threadFolderIdOf([threadFolderTag(a), threadFolderTag(b)])).toBe(b);
    expect(threadFolderIdOf(["keep"])).toBeNull();
  });
});
