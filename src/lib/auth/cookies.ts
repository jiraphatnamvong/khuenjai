/**
 * Holds an Invite Link token between opening /invite/<token> and coming back
 * from Google or the magic link. Short-lived and httpOnly; cleared after the
 * sign-in callback either way.
 */
export const INVITE_COOKIE = "kj-invite";
export const INVITE_COOKIE_MAX_AGE = 60 * 60;

/**
 * Where to go after signing in, when a signed-out person opened a Share Link.
 * Only /share/ paths are accepted when it is read back.
 */
export const RETURN_COOKIE = "kj-return";
export const RETURN_COOKIE_MAX_AGE = 60 * 60;

/** A safe place to return to after sign-in: a Share Link path, else Home. */
export function safeReturnPath(value: string | undefined): string {
  return value && /^\/share\/[A-Za-z0-9_-]{16,64}$/.test(value) ? value : "/";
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
