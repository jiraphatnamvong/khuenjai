/**
 * Holds an Invite Link token between opening /invite/<token> and coming back
 * from Google or the magic link. Short-lived and httpOnly; cleared after the
 * sign-in callback either way.
 */
export const INVITE_COOKIE = "kj-invite";
export const INVITE_COOKIE_MAX_AGE = 60 * 60;
