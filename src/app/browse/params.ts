import { BROWSE_PAGE_SIZE, BROWSE_SORTS, MAX_BULK_NOTES, type BrowseSort } from "@/lib/core";

/** Browse's search, sort and row count from its URL, cleaned up (the app and the demo read them alike). */
export function browseParams(params: Record<string, string | string[] | undefined>): { q: string; sort: BrowseSort; n: number } {
  const q = typeof params.q === "string" ? params.q.slice(0, 500) : "";
  const sort: BrowseSort = (BROWSE_SORTS as readonly string[]).includes(String(params.sort))
    ? (params.sort as BrowseSort)
    : "added";
  // How many rows are shown: whole pages only, so "Show more" survives a reload.
  const pages = Math.max(1, Math.trunc(Number(params.n) / BROWSE_PAGE_SIZE) || 1);
  return { q, sort, n: Math.min(pages * BROWSE_PAGE_SIZE, MAX_BULK_NOTES) };
}
