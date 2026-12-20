/**
 * The app's pages that need an account. A signed-out visitor is sent to sign
 * in first, and comes back after (?next=). The pages check again themselves
 * (requireUser): this is only the early, optimistic step that knows the path.
 * Public: /, /demo, /sign-in, /auth, /invite, /share (which signs in on its
 * own), /media and /api (which answer 404 or 401 themselves).
 */
const PRIVATE = ["/decks", "/browse", "/notes", "/assistant", "/settings", "/admin"];

const isPrivate = (pathname: string) => PRIVATE.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/**
 * Where the proxy sends a request before any page renders, or null to let it
 * through (docs/routing-plan.md, section 5). Always a temporary redirect: the
 * answer depends on a cookie, and browsers keep a permanent one forever.
 */
export function proxyRedirect({
  pathname,
  search,
  signedIn,
}: {
  pathname: string;
  /** The query string with its "?", or "". */
  search: string;
  signedIn: boolean;
}): string | null {
  if (pathname === "/") {
    // "About KhuenJai" links to /?home, the way back to the homepage when signed in.
    const home = new URLSearchParams(search).has("home");
    return signedIn && !home ? "/decks" : null;
  }
  if (!signedIn && isPrivate(pathname)) return `/sign-in?next=${encodeURIComponent(pathname + search)}`;
  return null;
}
