export const THREAD_FOLDER_DROP_ATTRIBUTE = "data-thread-folder-drop";
/** The drop zone that takes a thread out of its folder. */
export const UNFILED_DROP_ID = "none";
/** The folder area itself. A drop here does nothing, so a refused folder never pins or reorders. */
export const FOLDER_AREA_DROP_ID = "area";

/**
 * The innermost folder target under a point, or null outside the folder area. Reads the rows as
 * drawn, since a drag shifts them away from the positions dnd-kit measured.
 */
export function threadFolderDropAt(
  list: HTMLElement | null,
  point: { readonly x: number; readonly y: number },
): string | null {
  let dropId: string | null = null;
  for (const element of list?.querySelectorAll(`[${THREAD_FOLDER_DROP_ATTRIBUTE}]`) ?? []) {
    const rect = element.getBoundingClientRect();
    if (
      point.x >= rect.left &&
      point.x <= rect.right &&
      point.y >= rect.top &&
      point.y <= rect.bottom
    ) {
      dropId = element.getAttribute(THREAD_FOLDER_DROP_ATTRIBUTE);
    }
  }
  return dropId;
}
