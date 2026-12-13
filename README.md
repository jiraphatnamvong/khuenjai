# KhuenJai (ขึ้นใจ)

Anki-style spaced-repetition flashcards with an AI Assistant that writes the cards. Invite-only, Thai and English.

- What and why: [PRODUCT.md](PRODUCT.md), [docs/requirements.md](docs/requirements.md)
- Words we use: [CONTEXT.md](CONTEXT.md) (Anki and FSRS terms)
- Tech choices and build order: [docs/stack.md](docs/stack.md), decisions in [docs/adr/](docs/adr/)
- Visual design: [DESIGN.md](DESIGN.md), clickable prototype in [design/prototype/](design/prototype/index.html)

## Run it

Needs Node 22+.

```sh
npm install
cp .env.example .env.local   # then fill it in, see "Accounts to set up"
npm run db:migrate           # create the tables in Supabase
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit and database tests (the database tests use an in-memory Postgres, no account needed) |
| `npm run typecheck` / `npm run lint` | Type and lint checks, also run by CI on every push |
| `npm run db:generate` | Write a new SQL migration after changing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` |
| `npm run assistant -- <command>` | The Assistant's tools for Claude Code (the `/khuenjai` skill), with no API cost. `rules` lists them |
| `npm run invite` | Print a one-time Invite Link from the terminal (the Admin page does the same) |

**Windows: `Failed to load next.config.ts` with `ERR_SWC_NATIVE_CACHE`.** The `@swc/core` used by next-intl copies its compiler into `%LOCALAPPDATA%\swc` and refuses that folder when another account or app sandbox can write to `AppData\Local`. Set `SWC_NATIVE_BINDING_CACHE=C:\Users\YOU\.cache\swc` in `.env.local`.

## Accounts to set up

Everything below is free for a small group. Choose Singapore wherever a region is asked.

1. **Supabase** (database, sign-in, files): create a project in **Southeast Asia (Singapore)**.
   - Project Settings → API: copy the URL, the publishable key and the secret key into `.env.local`.
   - Connect → Transaction pooler: copy the connection string into `DATABASE_URL`.
   - Authentication → URL Configuration: set Site URL to your site, and add `http://localhost:3000/auth/callback` and `https://YOUR-SITE/auth/callback` to Redirect URLs.
2. **Google sign-in**: in Google Cloud Console, create an OAuth client (Web application) with the redirect URI shown in Supabase → Authentication → Sign In / Providers → Google, then paste the client ID and secret there.
3. **Email magic links**: Supabase's built-in email is for testing only. Before inviting friends, create a free **Resend** account and enter its SMTP details in Supabase → Authentication → Emails → SMTP.
4. **Vercel** (hosting): import the Git repository, add the same environment variables, and set `NEXT_PUBLIC_SITE_URL` to the Vercel address. `vercel.json` already pins functions to Singapore.

## Signing up

Nobody can sign up without an Invite Link (ADR 0005). The person whose email is `ADMIN_EMAIL` becomes the Admin on first sign-in. After that, the Admin creates Invite Links on the Admin page (Settings → Admin), each working once, for 7 days, and can revoke one that hasn't been used. The same page sets each User's daily Usage Limit. `npm run invite` still prints a link from the terminal. Someone who signs in without a valid link is signed out and their account is removed.

## License

[MIT](LICENSE) © 2026 Jiraphat Namvong
