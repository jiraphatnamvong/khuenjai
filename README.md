# KhuenJai (ขึ้นใจ)

Anki-style spaced-repetition flashcards with an AI Assistant that writes the cards. Give it a topic, a PDF or a photo, and it makes the cards; FSRS decides when you review each one. Thai and English, invite-only.

**Live:** https://khuenjai.vercel.app (sign-in needs an Invite Link)

**Latest release:** [v1.0.0](CHANGELOG.md)

**Try it without an account:** https://khuenjai.vercel.app/demo (the real screens on sample cards in your browser; nothing is saved)

![The Assistant: a request with a PDF attached, its reply, the 5 cards it made, Undo, and a delete it only suggested](docs/screenshots/assistant.png)

| Home | Study | Browse |
| --- | --- | --- |
| ![Today's cards to study and the deck tree with New and Due counts](docs/screenshots/home.png) | ![A vocabulary card with its Thai meaning, and the four rating buttons with their next intervals](docs/screenshots/study.png) | ![Browse: search, deck and tag filters, and the notes list](docs/screenshots/browse.png) |
| **Phone, Thai UI** | | |
| <img src="docs/screenshots/mobile-th.png" alt="Home on a phone in Thai, with the tab bar and the floating Study button" width="240"> | | |

<sub>Demo account and made-up cards on a local Supabase; regenerate with `npm run screenshots`.</sub>

## Features

- **AI Assistant (Claude API):** turns a topic, a PDF or a photo into cards, and reorganises or deletes Notes, Decks and Tags, through 10 tools. Each request can be undone in one step, deleted cards and their review history included. A whole Deck, or a delete in a Chat that had a file attached, waits for your OK. Chats can be renamed or deleted from the sidebar.
- **Study with FSRS:** `ts-fsrs` schedules every card. Again / Hard / Good / Easy show the next interval, the last review can be undone, and cards you keep failing get a `leech` tag.
- **Note Types:** Basic, Basic with a reversed card, and Vocabulary (word, pronunciation, Thai and English meaning, example, and an optional production card).
- **Browse:** search with `deck:`, `tag:` and `is:due`; move, tag, suspend and delete notes in bulk.
- **Share Links:** share a Deck; whoever opens the link adds their own copy, with their own study history.
- **Accounts:** Google or email magic-link sign-in, Invite Links only, and an Admin page for invites and each User's daily Assistant limit. Thai and English UI.

## Tech stack

Next.js 16 (App Router) · TypeScript · Supabase (Auth + Postgres) · Drizzle ORM · ts-fsrs · Claude API (Anthropic SDK) · next-intl · Vitest (with in-memory Postgres) · Playwright · Vercel

## Documentation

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
| `npm run screenshots` | Retake `docs/screenshots/` with a demo account and made-up cards on a local Supabase (`npx supabase start` first). Never touches `.env.local`'s project |

**Windows: `Failed to load next.config.ts` with `ERR_SWC_NATIVE_CACHE`.** The `@swc/core` used by next-intl copies its compiler into `%LOCALAPPDATA%\swc` and refuses that folder when another account or app sandbox can write to `AppData\Local`. Set `SWC_NATIVE_BINDING_CACHE=C:\Users\YOU\.cache\swc` in `.env.local`.

## Accounts to set up

Everything below is free for a small group. Choose Singapore wherever a region is asked.

1. **Supabase** (database, sign-in, files): create a project in **Southeast Asia (Singapore)**.
   - Project Settings → API: copy the URL, the publishable key and the secret key into `.env.local`.
   - Connect → Transaction pooler: copy the connection string into `DATABASE_URL`.
   - Authentication → URL Configuration: set Site URL to your site, and add `http://localhost:3000/auth/callback` and `https://YOUR-SITE/auth/callback` to Redirect URLs.
2. **Google sign-in**: in Google Cloud Console, create an OAuth client (Web application) with the redirect URI shown in Supabase → Authentication → Sign In / Providers → Google, then paste the client ID and secret there.
3. **Email magic links**: Supabase's built-in email is for testing only. Before inviting friends, create a free **Resend** account and enter its SMTP details in Supabase → Authentication → Emails → SMTP.
4. **Vercel** (hosting): import the Git repository, add the same environment variables, and set `NEXT_PUBLIC_SITE_URL` to the Vercel address. `vercel.json` already pins functions to Singapore. Also set `CRON_SECRET` to a random string (16+ characters) for Production, then redeploy: three times a day Vercel Cron calls `/api/keep-alive`, which queries the database so that Supabase's free plan doesn't pause the project after a week without use.

## Signing up

Nobody can sign up without an Invite Link (ADR 0005). The person whose email is `ADMIN_EMAIL` becomes the Admin on first sign-in. After that, the Admin creates Invite Links on the Admin page (Settings → Admin), each working once, for 7 days, and can revoke one that hasn't been used. The same page sets each User's daily Usage Limit. `npm run invite` still prints a link from the terminal. Someone who signs in without a valid link is signed out and their account is removed.

## License

[MIT](LICENSE) © 2026 Jiraphat Namvong
