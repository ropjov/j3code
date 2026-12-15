import { EnvironmentId, ProjectId, ThreadFolderId, type ThreadFolder } from "@t3tools/contracts";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  deleteThreadFolder,
  editThreadFolder,
  findThreadFolder,
  moveThreadFolder,
  newThreadFolder,
  planThreadFolderWrites,
  readThreadFolders,
} from "./threadFolders";

const NOW = Date.parse("2026-12-03T00:00:00.000Z");
const laptop = { environmentId: EnvironmentId.make("laptop"), id: ProjectId.make("p1") };
const desktop = { environmentId: EnvironmentId.make("desktop"), id: ProjectId.make("p2") };

const folder = (id: string, fields: Partial<ThreadFolder> = {}): ThreadFolder => ({
  id: ThreadFolderId.make(id),
  name: id,
  color: "blue",
  orderKey: id,
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...fields,
});

const configs = (
  ...entries: ReadonlyArray<readonly [typeof laptop, ReadonlyArray<ThreadFolder>]>
) =>
  new Map(
    entries.map(([member, threadFolders]) => [
      member.environmentId,
      {
        environment: { capabilities: { threadFolders: true } },
        settings: {
          ...DEFAULT_SERVER_SETTINGS,
          projectSettingsOverrides: { [member.id]: { defaultAutoPull: true, threadFolders } },
        },
      },
    ]),
  ) as never;

describe("readThreadFolders", () => {
  it("shows every machine's folders once, with the newest name", () => {
    const serverConfigs = configs(
      [laptop, [folder("b"), folder("c")]],
      [desktop, [folder("c", { name: "New", updatedAt: "2026-12-02T00:00:00.000Z" })]],
    );
    const folders = readThreadFolders([laptop, desktop], serverConfigs);
    expect(folders.map(({ name }) => name)).toEqual(["b", "New"]);
    expect(findThreadFolder(["other", "folder:c"], folders)?.name).toBe("New");
    // A tag whose folder is gone, or belongs to another project, leaves the thread unfiled.
    expect(findThreadFolder(["folder:z"], folders)).toBeNull();
  });
});

describe("planThreadFolderWrites", () => {
  it("sends the merged list to each machine and keeps the project's other settings", () => {
    const serverConfigs = configs([laptop, [folder("b")]], [desktop, [folder("c")]]);
    const writes = planThreadFolderWrites([laptop, desktop], serverConfigs, [
      deleteThreadFolder(folder("b"), NOW),
    ]);
    expect(writes.map(({ environmentId }) => environmentId)).toEqual(["laptop", "desktop"]);
    for (const [index, member] of [laptop, desktop].entries()) {
      const entry = writes[index]!.patch.projectSettingsOverrides?.[member.id];
      expect(entry?.defaultAutoPull).toBe(true);
      expect(entry?.threadFolders?.map(({ id, deletedAt }) => [id, deletedAt])).toEqual([
        ["b", "2026-12-03T00:00:00.000Z"],
        ["c", undefined],
      ]);
    }
  });
});

describe("folder edits", () => {
  it("win over the copy they replace even when its clock ran ahead", () => {
    const ahead = folder("b", { updatedAt: "2027-01-01T00:00:00.000Z" });
    expect(editThreadFolder(ahead, { name: "New" }, NOW).updatedAt).toBe(
      "2027-01-01T00:00:00.001Z",
    );
  });

  it("puts a new folder last", () => {
    const created = newThreadFolder([folder("b"), folder("y")], { name: "N", color: "red" }, NOW);
    expect(created.orderKey > "y").toBe(true);
  });

  it.each([
    ["up", "d", ["b", "d", "c"]],
    ["down", "b", ["c", "b", "d"]],
    ["up", "b", ["b", "c", "d"]],
  ] as const)("moves %s", (direction, id, expected) => {
    const folders = [folder("b"), folder("c"), folder("d")];
    const changed = new Map(
      moveThreadFolder(folders, ThreadFolderId.make(id), direction, NOW).map((f) => [f.id, f]),
    );
    const order = folders
      .map((f) => changed.get(f.id) ?? f)
      .toSorted((left, right) => (left.orderKey < right.orderKey ? -1 : 1));
    expect(order.map((f) => f.id)).toEqual(expected);
  });

  it("moves between folders two machines gave the same place", () => {
    const folders = [folder("a1", { orderKey: "n" }), folder("a2", { orderKey: "n" })];
    const changed = moveThreadFolder(folders, ThreadFolderId.make("a2"), "up", NOW);
    const order = folders
      .map((f) => changed.find(({ id }) => id === f.id) ?? f)
      .toSorted((left, right) => (left.orderKey < right.orderKey ? -1 : 1));
    expect(order.map((f) => f.id)).toEqual(["a2", "a1"]);
  });
});
