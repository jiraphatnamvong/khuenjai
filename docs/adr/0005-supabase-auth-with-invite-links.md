# Supabase Auth for sign-in, with our own Invite Link check

**Users** sign in with Google or an email magic link through Supabase Auth, and we store no passwords. Magic-link emails are sent through Resend, because Supabase's built-in email is for testing only. Supabase Auth does not know about **Invite Links**, so the check is ours. Opening an **Invite Link** saves its token in a short-lived cookie. On the first sign-in, the auth callback marks the link as used and creates the **User**'s row in the same database transaction. A person who signs in with no valid **Invite Link** and no existing **User** row is signed out, and their auth account is deleted. The first **Admin** is set by an environment variable holding their email. We chose Supabase Auth because it lives in the same database as our data (a **User**'s ID is the auth user's ID) and costs nothing at our size. Moving to another auth provider later would mean moving every account and its ID, which is why this is recorded.

## Considered Options

- **Clerk**: the best ready-made screens, and it has an invite-only mode, but its invitations are sent to an email address, while an **Invite Link** is a link the **Admin** can share anywhere (for example in LINE). It is also another vendor, and user IDs would live outside our database.
- **Auth.js or Better Auth (self-run)**: free and flexible, but we would own sessions, email sending and security fixes.
- **Firebase Auth**: solid and free, but a second vendor next to a Postgres database.
