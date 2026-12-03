import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { OlderSettledScope } from "@t3tools/client-runtime/state/threads";
import type { ContextMenuSource, ThreadFolder } from "@t3tools/contracts";
import { ChevronDownIcon, FolderIcon, FolderOpenIcon, PlusIcon } from "lucide-react";
import { T, useGT, Var } from "gt-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { projectIconColorClassName } from "../../projectIconColors";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../../state/olderSettledShelf";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarFolderStatusDot } from "./SidebarFolderStatusDot";
import { SortableSidebarMarker } from "./SidebarListMarkers";
import {
  FOLDER_AREA_DROP_ID,
  THREAD_FOLDER_DROP_ATTRIBUTE,
  UNFILED_DROP_ID,
} from "./threadFolderDrop";

type RenderFolderRow = (
  thread: EnvironmentThreadShell,
  section: "active" | "settled",
  parentRow: string,
) => ReactNode;

// Lines up with the folder's thread titles.
const FOLDER_LINE_CLASS_NAME =
  "flex h-8 w-full cursor-pointer items-center rounded-md ps-9 text-left text-xs text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-disabled:cursor-default";

export interface SidebarThreadFolderSection {
  readonly folder: ThreadFolder;
  readonly group: SidebarProjectSnapshot;
  readonly collapsed: boolean;
  readonly count: number;
  /** The rows to draw: every thread when open, else only the open thread. */
  readonly threads: readonly EnvironmentThreadShell[];
  readonly hiddenThreads: readonly EnvironmentThreadShell[];
  readonly settled: {
    readonly expanded: boolean;
    /** The rows to draw. */
    readonly threads: readonly EnvironmentThreadShell[];
    /** Every settled thread of the folder this client holds. */
    readonly known: readonly EnvironmentThreadShell[];
    readonly visibleCount: number;
    readonly scopes: ReadonlyArray<OlderSettledScope>;
  };
}

/** The folder's sidebar tree row; its thread rows name it as their parent. */
export const sidebarThreadFolderRowId = (folder: Pick<ThreadFolder, "id">) =>
  `thread-folder:${folder.id}`;

export const sidebarFolderSettledRowId = (folder: Pick<ThreadFolder, "id">) =>
  `${sidebarThreadFolderRowId(folder)}:settled`;

/** The user's folders, as one item of the sortable list, so a drag moves them together. */
export function SidebarThreadFolders(props: {
  sections: readonly SidebarThreadFolderSection[];
  dropId: string | null;
  /** A filed thread is being dragged, so offer a way out of its folder. */
  offersUnfile: boolean;
  renderRow: RenderFolderRow;
  onToggle: (section: SidebarThreadFolderSection) => void;
  onToggleSettled: (section: SidebarThreadFolderSection) => void;
  onShowMoreSettled: (section: SidebarThreadFolderSection) => void;
  onNewThread: (section: SidebarThreadFolderSection) => void;
  onContextMenu: (
    section: SidebarThreadFolderSection,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  return (
    <SortableSidebarMarker marker="thread-folders" data-testid="sidebar-thread-folders">
      <ul
        role="presentation"
        {...{ [THREAD_FOLDER_DROP_ATTRIBUTE]: FOLDER_AREA_DROP_ID }}
        className="flex flex-col gap-px pb-1"
      >
        {props.sections.map((section) => {
          const folderRow = sidebarThreadFolderRowId(section.folder);
          return (
            <li
              key={section.folder.id}
              {...{ [THREAD_FOLDER_DROP_ATTRIBUTE]: section.folder.id }}
              className={cn(
                "list-none rounded-md",
                props.dropId === section.folder.id &&
                  "bg-primary/5 ring-1 ring-inset ring-primary/40",
              )}
            >
              <SidebarThreadFolderHeader
                section={section}
                onToggle={props.onToggle}
                onNewThread={props.onNewThread}
                onContextMenu={props.onContextMenu}
              />
              {section.threads.length > 0 ? (
                <ul role="presentation" className="flex flex-col gap-px">
                  {section.threads.map((thread) => props.renderRow(thread, "active", folderRow))}
                </ul>
              ) : null}
              {section.collapsed ? (
                <FolderSettledRows section={section} renderRow={props.renderRow} />
              ) : (
                <SidebarFolderSettled
                  section={section}
                  renderRow={props.renderRow}
                  onToggle={props.onToggleSettled}
                  onShowMore={props.onShowMoreSettled}
                />
              )}
            </li>
          );
        })}
        {props.offersUnfile ? (
          <li
            {...{ [THREAD_FOLDER_DROP_ATTRIBUTE]: UNFILED_DROP_ID }}
            className={cn(
              "flex h-9 list-none items-center justify-center rounded-md border border-dashed border-sidebar-foreground/25 text-xs text-sidebar-foreground/80",
              props.dropId === UNFILED_DROP_ID && "border-primary/40 bg-primary/5 text-primary",
            )}
          >
            <T>Remove from folder</T>
          </li>
        ) : null}
      </ul>
    </SortableSidebarMarker>
  );
}

function FolderSettledRows(props: {
  section: SidebarThreadFolderSection;
  renderRow: RenderFolderRow;
}) {
  const { folder, settled } = props.section;
  return settled.threads.length === 0 ? null : (
    <ul role="presentation" className="flex flex-col gap-px">
      {settled.threads.map((thread) =>
        props.renderRow(thread, "settled", sidebarFolderSettledRowId(folder)),
      )}
    </ul>
  );
}

/** An open folder's settled threads. Reads the older ones in pages, as the Settled section does. */
function SidebarFolderSettled(props: {
  section: SidebarThreadFolderSection;
  renderRow: RenderFolderRow;
  onToggle: (section: SidebarThreadFolderSection) => void;
  onShowMore: (section: SidebarThreadFolderSection) => void;
}) {
  const gt = useGT();
  const { section } = props;
  const { folder, settled } = section;
  const shelf = useOlderSettledShelf({
    scopes: settled.scopes,
    expanded: true,
    visibleCount: settled.visibleCount,
  });
  // Most projects have no older settled threads, and their folders need no read to know it.
  const hasOlder = settled.scopes.some(({ environmentId, projectIds }) => {
    const counts = shelf.environments.get(environmentId)?.older?.counts;
    return projectIds?.some((projectId) => (counts?.get(projectId) ?? 0) > 0) === true;
  });
  useOlderSettledShelfGrowth(hasOlder ? shelf : { ...shelf, visibleCount: 0 }, settled.known);
  const mayHaveMore =
    hasOlder &&
    [...shelf.environments.values()].some(
      ({ older, pages }) => older !== null && pages.frontier !== null,
    );
  if (settled.known.length === 0) return null;
  const rowId = sidebarFolderSettledRowId(folder);
  const count = settled.known.length;
  return (
    <>
      <button
        type="button"
        data-sidebar-row={rowId}
        data-sidebar-parent={sidebarThreadFolderRowId(folder)}
        data-thread-selection-safe
        aria-expanded={settled.expanded}
        onClick={() => props.onToggle(section)}
        className={cn(FOLDER_LINE_CLASS_NAME, "justify-between pe-2.5")}
      >
        <span className="truncate">{gt({ context: "sidebar section" })`Settled`}</span>
        <span className="flex items-center gap-2.5 tabular-nums">
          {mayHaveMore ? `${count}+` : count}
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3 transition-transform", !settled.expanded && "-rotate-90")}
          />
        </span>
      </button>
      <FolderSettledRows section={section} renderRow={props.renderRow} />
      {settled.expanded && (count > settled.visibleCount || mayHaveMore) ? (
        <button
          type="button"
          data-sidebar-row={`${rowId}:more`}
          data-sidebar-parent={rowId}
          aria-disabled={shelf.loading}
          onClick={() => {
            if (shelf.loading) return;
            shelf.retry();
            // A failed page was already counted when it was first asked for.
            if (!shelf.failed) props.onShowMore(section);
          }}
          className={FOLDER_LINE_CLASS_NAME}
        >
          {shelf.loading
            ? gt`Loading`
            : shelf.failed
              ? gt`Could not load older threads. Retry`
              : gt`Show more`}
        </button>
      ) : null}
    </>
  );
}

function SidebarThreadFolderHeader(props: {
  section: SidebarThreadFolderSection;
  onToggle: (section: SidebarThreadFolderSection) => void;
  onNewThread: (section: SidebarThreadFolderSection) => void;
  onContextMenu: (
    section: SidebarThreadFolderSection,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const gt = useGT();
  const { section } = props;
  const { folder, group, collapsed, count } = section;
  const rowId = sidebarThreadFolderRowId(folder);
  const Icon = collapsed ? FolderIcon : FolderOpenIcon;
  return (
    <div className="group/thread-folder relative" data-testid="sidebar-thread-folder">
      <button
        type="button"
        data-sidebar-row={rowId}
        data-thread-selection-safe
        aria-expanded={!collapsed}
        onClick={() => props.onToggle(section)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextMenu(
            section,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
        className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <Icon
          aria-hidden
          className={cn("size-4 shrink-0", projectIconColorClassName(folder.color))}
        />
        <span className="min-w-0 truncate text-sm font-medium text-sidebar-foreground/90">
          {folder.name}
        </span>
        <span className="min-w-8 flex-1 truncate text-xs text-sidebar-muted-foreground">
          {group.displayName}
        </span>
        <SidebarFolderStatusDot hiddenThreads={section.hiddenThreads} />
        <span className="flex min-w-4 shrink-0 justify-end text-xs tabular-nums text-sidebar-muted-foreground group-hover/thread-folder:invisible group-has-[[data-sidebar-action-for]:focus]/thread-folder:invisible pointer-coarse:invisible">
          {count > 0 ? count : null}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
            collapsed && "-rotate-90",
          )}
        />
      </button>
      {/* Sits over the count, which hides on hover or focus, and left of the chevron. */}
      <span className="absolute inset-y-0 right-6 flex items-center opacity-0 focus-within:opacity-100 group-hover/thread-folder:opacity-100 pointer-coarse:opacity-100">
        <SharedTooltipTrigger
          render={
            <Button
              data-sidebar-action-for={rowId}
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`New thread in ${{ project: folder.name }}`}
              onClick={() => props.onNewThread(section)}
            />
          }
          label={
            <T>
              New thread in <Var>{folder.name}</Var>
            </T>
          }
        >
          <PlusIcon aria-hidden />
        </SharedTooltipTrigger>
      </span>
    </div>
  );
}
