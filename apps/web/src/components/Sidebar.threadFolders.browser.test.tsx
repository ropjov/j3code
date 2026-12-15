import { createMemoryHistory } from "@tanstack/react-router";
import { ProjectId, ThreadFolderId, type ThreadFolder } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
// The thread route loads ChatView lazily; its first transform would eat the test's timeout.
import "~/components/ChatView";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  dispatchedCommands,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  PROJECT_ID,
  threadWithHistory,
  type FakeDriver,
} from "../../test/fakeEnvironment";
import { act, render } from "../../test/render";

// The socket is the only fake layer.
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

vi.mock(import("~/rpc/requestLatencyState"), async (original) => ({
  ...(await original()),
  trackRpcRequestSent: () => {},
}));

const folder = (id: string, name: string): ThreadFolder => ({
  id: ThreadFolderId.make(id),
  name,
  color: "blue",
  orderKey: "n",
  updatedAt: "2026-01-01T00:00:00.000Z",
});

const pointer = (type: string, x: number, y: number) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    isPrimary: true,
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    clientX: x,
    clientY: y,
  });

// One test, since the app keeps its connection for the whole file.
it("holds settled threads, takes drops of its own project's threads and ignores other folders", async () => {
  await page.viewport(1400, 900);
  const thread = threadWithHistory("visible", 1);
  const other = ProjectId.make("project-other");
  using _environment = installFakeEnvironment(
    [
      thread,
      { ...threadWithHistory("filed", 1), settled: true, tags: ["folder:mine"] },
      { ...threadWithHistory("loose", 1), settled: true, tags: ["folder:deleted"] },
    ],
    {
      acceptCommands: true,
      extraProjects: [{ id: other, title: "other" }],
      settings: {
        projectSettingsOverrides: {
          [PROJECT_ID]: { threadFolders: [folder("mine", "Mine")] },
          [other]: { threadFolders: [folder("theirs", "Theirs")] },
        },
      },
    },
  );
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  const router = getRouter(
    createMemoryHistory({ initialEntries: [`/${ENVIRONMENT_ID}/${thread.id}`] }),
  );
  await router.load();
  await using _app = await render(<AppRoot router={router} />, {
    // AppRoot brings its own router.
    router: false,
  });
  const row = page.getByTestId("sidebar-row-card").filter({ hasText: thread.title });
  const header = (name: string) =>
    page.getByTestId("sidebar-thread-folder").filter({ hasText: name });
  await expect.element(row).toBeVisible();
  await expect.element(header("Theirs")).toBeVisible();

  await expect
    .element(page.getByTestId("sidebar-settled-shelf-toggle"))
    .toHaveTextContent("Settled1");
  const folders = page.getByTestId("sidebar-thread-folders");
  const folderSettled = folders.getByRole("button", { name: /^Settled/ });
  // The shift guard drops pointer presses on a row that appeared under 500ms ago; keys pass.
  folderSettled.element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(folders.getByText("Thread filed")).toBeInTheDocument();
  expect(folders.getByText("Thread loose").query()).toBeNull();

  const dragTo = async (name: string) => {
    const from = row.element().getBoundingClientRect();
    const start = { x: from.x + 30, y: from.y + 10 };
    // The shift guard drops presses on rows that just appeared; this press comes long after.
    using _late = vi.spyOn(performance, "now").mockReturnValue(1e9);
    await act(() => {
      row.element().dispatchEvent(pointer("pointerdown", start.x, start.y));
      document.dispatchEvent(pointer("pointermove", start.x, start.y - 12));
    });
    const to = () => {
      const rect = header(name).element().getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    };
    // The drag's section labels shift the folders, so aim again once they show.
    await act(() => document.dispatchEvent(pointer("pointermove", to().x, to().y)));
    await act(() => document.dispatchEvent(pointer("pointermove", to().x, to().y)));
    await act(() => document.dispatchEvent(pointer("pointerup", to().x, to().y)));
  };
  const changes = () =>
    dispatchedCommands().filter(({ type }) => type !== "thread.visit" && type !== "thread.create");

  await dragTo("Theirs");
  await dragTo("Mine");
  await vi.waitFor(() => expect(changes()).not.toHaveLength(0));
  // regression: a drop on another project's folder pinned the thread
  expect(changes()).toEqual([
    expect.objectContaining({ type: "thread.tag.set", tag: "folder:mine", tagged: true }),
  ]);
});
