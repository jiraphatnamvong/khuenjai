import { BROWSE_PAGE_SIZE, type BrowseSort } from "@/lib/core";

/**
 * Every in-app address in one place (docs/routing-plan.md). `base` is "" for
 * the app and "/demo" for the demo, which copies the app's paths, so moving a
 * path here moves it in both. Public addresses that are never prefixed
 * (sign-in, Share Links) stay where they are.
 */
export function appPaths(base = "") {
  return {
    base,
    home: () => base || "/",
    study: (deckId: string) => `${base}/study/${deckId}`,
    browse: ({ q = "", sort = "added", n }: { q?: string; sort?: BrowseSort; n?: number } = {}) => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q);
      if (sort !== "added") params.set("sort", sort);
      if (n && n > BROWSE_PAGE_SIZE) params.set("n", String(n));
      const query = params.toString();
      return query ? `${base}/browse?${query}` : `${base}/browse`;
    },
    assistant: (chat?: string) => (chat ? `${base}/assistant?chat=${encodeURIComponent(chat)}` : `${base}/assistant`),
    newNote: () => `${base}/notes/new`,
    /** Edit a Note; `from` is where Close goes back to. */
    note: (noteId: string, from?: string) => `${base}/notes/${noteId}${from ? `?from=${encodeURIComponent(from)}` : ""}`,
    settings: () => `${base}/settings`,
    signIn: () => "/sign-in",
  };
}

export type AppPaths = ReturnType<typeof appPaths>;
