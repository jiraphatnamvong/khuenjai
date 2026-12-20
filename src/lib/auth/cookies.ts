import type { Route } from "next";
/**
 * Holds an Invite Link token between opening /invite/<token> and coming back
 * from Google or the magic link. Short-lived and httpOnly; cleared after the
 * sign-in callback either way.
 */
export const INVITE_COOKIE = "kj-invite";
export const INVITE_COOKIE_MAX_AGE = 60 * 60;

/**
 * Where to go after signing in (the sign-in page's ?next=), kept between the
 * sign-in form and the callback. Checked by safeReturnPath when read back.
 */
export const RETURN_COOKIE = "kj-return";
export const RETURN_COOKIE_MAX_AGE = 60 * 60;

const CHECK_ORIGIN = "http://khuenjai.invalid";

/**
 * A safe place to go back to: one of our own paths, else `fallback`. Used for
 * the sign-in page's ?next= and the Note page's ?from=, so neither can send
 * anyone to another site (an open redirect). Refused:
 * - anything that is not a path ("https://…", "evil"), or that a browser reads
 *   as another site ("//evil", "/\\evil");
 * - control characters, which browsers drop ("/\t/evil" becomes "//evil");
 * - "." and ".." path segments, also written %2e: the parser folds them away,
 *   so "/..//evil" would come out as "//evil";
 * - the sign-in pages themselves and /api, which are never a place to land.
 * What is returned is the path as the URL parser reads it, checked once more.
 */
export function safeReturnPath(value: unknown, fallback = "/decks"): Route {
  const otherwise = fallback as Route;
  if (typeof value !== "string" || value.length > 2000) return otherwise;
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return otherwise;
  const path = value.split(/[?#]/, 1)[0];
  if (/(^|\/)(\.|%2e){1,2}(\/|$)/i.test(path)) return otherwise;
  let url: URL;
  try {
    url = new URL(value, CHECK_ORIGIN);
  } catch {
    return otherwise;
  }
  if (url.origin !== CHECK_ORIGIN || url.pathname.startsWith("//")) return otherwise;
  if (/^\/(sign-in|sign-out|auth|api)(\/|$)/.test(url.pathname)) return otherwise;
  return (url.pathname + url.search + url.hash) as Route;
}

/**
 * Whether a cookie holds a Supabase Auth session: sb-<project>-auth-token, or
 * one chunk of it (.0, .1, …) when it is too big for one cookie. It only says a
 * session may exist, for cheap UI choices such as a loading skeleton;
 * getCurrentUser() is what verifies it.
 */
export function isSessionCookie(name: string): boolean {
  return /^sb-[^.]+-auth-token(\.\d+)?$/.test(name);
}
