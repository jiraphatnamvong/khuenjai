import type { Route } from "next";
import { BROWSE_PAGE_SIZE, type BrowseSort } from "@/lib/core";

/**
 * A path this module built. Next.js checks literal hrefs against the real
 * routes (typedRoutes), but not strings built at run time, so they are cast
 * here, in one place, and paths.test.ts checks each one against src/app.
 */
const route = (path: string) => path as Route;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every in-app address in one place (docs/routing-plan.md). `base` is "" for
 * the app and "/demo" for the demo, which copies the app's paths, so moving a
 * path here moves it in both. Public addresses that are never prefixed
 * (sign-in, Share Links) stay where they are.
 */
export function appPaths(base = "") {
  return {
    base,
    /** The Board: /decks in the app, the demo's own front page in the demo. */
    home: () => route(base || "/decks"),
    study: (deckId: string) => route(`${base}/decks/${deckId}/study`),
    browse: ({ q = "", sort = "added", n }: { q?: string; sort?: BrowseSort; n?: number } = {}) => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q);
      if (sort !== "added") params.set("sort", sort);
      if (n && n > BROWSE_PAGE_SIZE) params.set("n", String(n));
      const query = params.toString();
      return route(query ? `${base}/browse?${query}` : `${base}/browse`);
    },
    /** The latest Chat, one Chat by id, or "new" for a blank one. */
    assistant: (chat?: string) => route(chat ? `${base}/assistant/${encodeURIComponent(chat)}` : `${base}/assistant`),
    newNote: () => route(`${base}/notes/new`),
    /** Edit a Note; `from` is where Close goes back to. */
    note: (noteId: string, from?: string) => route(`${base}/notes/${noteId}${from ? `?from=${encodeURIComponent(from)}` : ""}`),
    settings: () => route(`${base}/settings`),
    /** Sign in, then come back to `next` (checked again by safeReturnPath when read). */
    signIn: (next?: string) => route(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"),
    /** The public homepage, even when signed in (the proxy sends a bare "/" on to /decks). */
    about: () => route("/?home"),
  };
}

export type AppPaths = ReturnType<typeof appPaths>;

/**
 * Which Chat an Assistant path names, from its segments after /assistant:
 * null for none (the latest), "new", or a Chat id; undefined for anything
 * else, which is a 404.
 */
export function chatFromSegments(segments: string[] | undefined): string | null | undefined {
  if (!segments || segments.length === 0) return null;
  if (segments.length > 1) return undefined;
  const [one] = segments;
  return one === "new" || UUID.test(one) ? one : undefined;
}

/** The same, from a whole pathname, for client components that follow history.replaceState. */
export function chatFromPath(pathname: string, base = ""): string | null | undefined {
  const prefix = `${base}/assistant`;
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return undefined;
  return chatFromSegments(pathname.slice(prefix.length).split("/").filter(Boolean));
}
