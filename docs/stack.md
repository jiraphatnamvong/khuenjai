# KhuenJai (ขึ้นใจ): technical stack

The chosen tools for the first version, the rough data model, the biggest technical risks, and the order to build in. Terms are defined in [CONTEXT.md](../CONTEXT.md), and scope is in [requirements.md](requirements.md). Hard-to-reverse choices have their own ADRs: [0003](adr/0003-nextjs-on-vercel.md) (framework and hosting), [0004](adr/0004-supabase-postgres.md) (database), [0005](adr/0005-supabase-auth-with-invite-links.md) (auth).

Decided on 2026-09-30.

The rule behind every choice: one language (TypeScript), one app (a monolith), one backend vendor (Supabase), free tiers first, and existing libraries for anything hard (FSRS, HTML cleaning, SQLite reading).

## The stack

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | One language for browser, server, and shared logic such as scheduling and `.apkg` parsing. |
| Framework | Next.js (App Router), one app | Pages, API routes and streaming in one project; the biggest hiring pool and the most examples online. |
| Hosting | Vercel, functions in Singapore (`sin1`, pinned in `vercel.json`) | Push to deploy, preview links for every branch, free for a small private group. The functions must sit next to the database: measured 2026-10-02, one query from Bangkok to Supabase Singapore takes ~37 ms, and a page makes several in a row; from Vercel's default US region it would be ~200 ms each. |
| Database | Supabase Postgres, Singapore region | Plain Postgres (no lock-in), close to Thai users, and one vendor for database, auth and files. |
| ORM and migrations | Drizzle ORM + drizzle-kit | Thin, SQL-like, typed; migrations are plain SQL files kept in git. |
| Auth | Supabase Auth: Google + email magic link | No passwords to store; the **Invite Link** check is our own small step on first sign-in (ADR 0005). |
| Email (magic links) | Resend, as Supabase's SMTP | Supabase's built-in email is for testing only; Resend's free plan is 3,000 emails a month. |
| File storage (**Media**) | Supabase Storage, private bucket `media` | Same vendor and same login; images are shown through short-lived signed URLs (details under Data model). |
| Scheduling | `ts-fsrs` | The official TypeScript FSRS library from the same group that built FSRS for Anki. Never hand-rolled. |
| AI provider | Claude via the Anthropic API | `claude-sonnet-5-5` at effort `medium` for **Chat** replies and `claude-haiku-4-5` for **Chat** titles, chosen by the User on 2026-10-02 for a budget of about $20 a month. Model IDs live in one config file (`src/lib/assistant/config.ts`). Server-side refusal fallback (`fallbacks: "default"`) is on. |
| AI integration | The official Anthropic SDK (`@anthropic-ai/sdk`), a manual streaming tool loop, and a route handler that streams newline-delimited JSON to the panel | Changed from the Vercel AI SDK on 2026-10-02: the official SDK covers streaming, tools, caching, refusal fallback and token counts, and our chat UI is our own markup either way. |
| Assistant changes | Claude tool use | Write tools change data directly and record each change for **Undo**; `delete` deletes **Notes** and **Tags** with a snapshot for **Undo**, and saves a pending **Suggestion** instead for a whole **Deck**, in a **Chat** that has had a **Source**, or past 200 **Notes** in a request. Every tool input is checked with a schema (zod). See "How the Assistant works" below. |
| PDF **Source** | Sent to Claude as a PDF document | Claude reads the text and the page images, including scanned Thai pages, so there is no PDF parsing code. Page limit checked on the server with `pdf-lib`. |
| Photo **Source** | Resized in the browser, sent to Claude as an image | Resizing (about 1568 px on the long side) keeps requests small and cheap. |
| `.apkg` import / export (cut from the first version 2026-10-02; the plan stays for later) | Parsed in the browser: `fflate` (zip) + `fzstd` (newer Anki compression) + `sql.js` (SQLite in WebAssembly) | Big **Deck Packages** never pass through a server function, so there are no size or time limits. The browser sends clean data to the server in batches. Export is built the same way. |
| Note field editor | Tiptap | A headless rich-text editor (bold, italic, images) that takes our own design. |
| HTML safety | `sanitize-html` on the server | Every **Note** field is cleaned with an allowlist before it is saved (imports, Assistant, Share Links). |
| i18n | `next-intl`, no language in the URL | Thai and English message files; the language is saved in the **User**'s settings. More languages means adding one file. |
| Styling | Design tokens as CSS variables in one `tokens.css`, component styles in CSS Modules | Takes the design work's tokens and markup as they are, with no extra build tool. If the design output uses Tailwind, Tailwind v4 reads the same CSS variables. |
| UI building blocks | Radix Primitives (unstyled) | Accessible dialogs, menus and tabs that carry no look of their own. |
| Validation | zod | One schema for forms, API input and the Assistant's tool input. |
| Tests | Vitest (logic), Playwright (a few end-to-end checks) | Scheduling and import logic need real tests; the UI needs only a smoke test. |
| CI | GitHub Actions: typecheck, lint, test | Runs on every push; Vercel deploys `main` to production. |
| Errors | Sentry (free plan) | We hear about crashes before friends message us. |
| Backups | Nightly `pg_dump` from GitHub Actions | The Supabase free plan has no backups. |

### How the Assistant works

1. The browser sends the **User**'s message (and any **Source**) to one API route, which streams the reply back.
2. Before calling Claude, the route checks and adds 1 to the **User**'s **Usage Limit** count for today in one atomic database update. If the limit is reached, Claude is not called.
3. Claude gets two kinds of tools:
   - **Read tools** that run on the server, such as `get_deck_tree`, `search_notes`, `get_leeches` and `get_review_stats`. The **User** ID always comes from the login session, never from the model, so the **Assistant** can only read the **User**'s own data.
   - **Write tools** that change data directly ([ADR 0006](adr/0006-assistant-acts-directly-with-undo.md)): `create_notes`, `edit_notes`, `move_notes`, `tag_notes`, `untag_notes`, `create_deck`, `rename_deck`, `move_deck`, `rename_tag`. Each takes a list, up to 200 items per call, so reorganizing a big **Deck** takes a few calls instead of hundreds. Each one calls the same server function as doing that change by hand (same HTML cleaning, same checks, `user_id` from the session), and in the same transaction saves an `assistant_changes` row per item holding what it looked like before.
   - **`delete`** ([ADR 0007](adr/0007-assistant-deletes-with-undo.md)): deletes **Notes** and **Tags** at once, saving a snapshot of each (the rows as `to_jsonb`: **Note**, **Cards**, **Review Log**, **Tag** names, images) in `assistant_changes.before`. A whole **Deck**, anything in a **Chat** that has had a **Source** attached, or **Notes** past the first 200 in one request, become a pending **Suggestion** instead; the browser shows it with Keep / Delete, and **Keep all** / **Delete all** for two or more. Accepting deletes with a snapshot recorded in the same request, so its **Undo** covers it. If the target changed after the **Suggestion** was made (a **Deck** with more **Notes** than then), it is marked out of date instead.
   - There are no tools for a **Card**'s schedule (suspend, forget, set due date).
4. **Undo** reverses one reply's `assistant_changes` rows in reverse order, in one transaction: it deletes created **Notes** and **Decks**, puts edited fields, **Decks** and **Tags** back, moves moved items back, and restores deleted **Notes**, **Decks** and **Tags** from their snapshots with the same ids (`jsonb_populate_recordset`), **Review Log** included. It skips, and names in the reply, any item whose `version` no longer matches what the **Assistant** left (the **User** edited it by hand since) and any created **Note** whose **Cards** have a **Review Log** since, so **Undo** never throws away the **User**'s own work or study history. **Undo** stays available on every reply of the **Chat**.
5. Cost controls: at most 20 tool steps per request; prompt caching for the system prompt, the tools and any **Source** (so each tool step does not pay for the PDF again); a **Chat** is never trimmed or edited, because Claude Sonnet 5.5 rejects edited history (its thinking is bound to the conversation): the transcript is stored append-only, verbatim, and a **Chat** past 40 requests asks the **User** to start a New **Chat**; the tokens of every request are saved so the **Admin** can see the spend.
6. A **Source** is sent only with the message it is attached to. It is not saved in the database or in storage. PDFs bigger than Vercel's 4.5 MB request limit go to a private temporary bucket by signed upload URL, are read once, and are deleted right after the reply (a cron job removes anything older than one hour, just in case). In later messages of the same **Chat**, the **Assistant** sees the changes and **Suggestions** it made, not the file itself. The browser keeps the `File` object in memory while the **Chat** is open and shows a "use same PDF" chip on the next message, and tapping it sends the file again (a large PDF goes through the temporary bucket again). Nothing is kept on the server, and closing the tab drops the file. Each reuse pays for reading the file again, so reuse is opt-in per message rather than automatic.
7. **Through Claude Code, with no API cost** (added 2026-10-03, for the owner's own use): `npm run assistant` (`scripts/assistant.ts`) runs the same tools through `runTool` as the `ADMIN_EMAIL` **User**, straight against the database in `.env.local`. `start` opens a new **Chat** with one turn, each write tool records its changes on that turn, and `finish` saves Claude Code's recap as the reply, so the request shows in the Assistant page with its changes and **Undo** like any other. `rules` prints the system prompt and tool inputs, so the app and Claude Code share one set of card-writing rules. It never touches the **Usage Limit**. The user-level Claude Code skill `/khuenjai` (`~/.claude/skills/khuenjai/SKILL.md`) drives it.
   *Built 2026-10-02 (slice 2):* photos are resized in the browser (1568 px, JPEG) and PDFs up to 3 MB go inside the request; larger PDFs (up to 20 MB) go to the private `sources` bucket, created on first use, by a one-time signed upload URL under the **User**'s own folder, and are deleted when the request ends. PDFs over 30 pages are refused before the **Usage Limit** is counted. The transcript keeps a one-line note instead of the file, so a later request sends a different earlier message than Claude saw; requests therefore set `thinking.block_binding.prefix_mismatch_behavior: "drop_block"` (beta `thinking-binding-controls-2026-08-01`), which drops the reasoning notes tied to the old history instead of refusing the request. Still to add before going live: the hourly cleanup job for files a crashed request left in the bucket.

### URL paths (changed 2026-12-20)

`/` is the public homepage; the signed-in app starts at `/decks` (Anki's name for that screen). Full map and reasons: `docs/routing-plan.md`.

- `src/proxy.ts` refreshes the session, then (`src/lib/auth/proxy-rules.ts`) sends a signed-in person at `/` to `/decks` and a signed-out one at a private page to `/sign-in?next=<page>`, both as 307s, for page loads only (never a Server Action's POST). `/?home` skips the first. Pages still check the User themselves.
- Study is `/decks/<id>/study` and a Chat is `/assistant/<id>`; old addresses get 308s (`next.config.ts`, and `permanentRedirect` for `?chat=`). Share Links, Invite Links, `/auth/callback` and `/media/<name>` never move.
- Every in-app path is built by `src/lib/paths.ts`, shared with the demo (`/demo/...`). `typedRoutes` is on.
- Only `/` and `/demo` may be indexed (`robots.ts`, `sitemap.ts`; the root layout's default is noindex).

### The public demo (`/demo`, added 2026-12-20)

For visitors without an Invite Link (recruiters, mostly). It must never touch the real database or cost more than a few cents a day.

1. **Data in the browser.** `/demo` runs Postgres compiled to WebAssembly ([PGlite](https://pglite.dev)) in the visitor's tab. It applies the same migrations (served as one file by `/demo/schema.sql`, built at build time) and seeds about 30 sample **Notes** (`src/demo/sample-data.ts`). Each **Card**'s **Review** history is planned with the real scheduler and replayed through `recordReview`, shifted by whole days so some **Cards** are **Due** today. A reload or *Start over* begins again; nothing is saved anywhere. PGlite (about 15 MB before compression) is downloaded only by demo pages.
2. **Same screens, same handlers.** Every server action is a thin wrapper over a handler in `src/lib/actions/*` that takes an `ActionContext` (database, current **User**, revalidate). Client screens call actions and build links through `useAppEnv()` (`src/components/AppEnv.tsx`, paths in `src/lib/paths.ts`); the app gets its server actions and real paths, the demo gets the same handlers on PGlite and paths under `/demo`. Pictures, **Sources** and **Share Links** need server storage, so the demo turns them off.
3. **The Assistant.** `runTurn` takes an `AssistantModel` (`src/lib/assistant/model.ts`): the app uses `anthropicModel()` on the server; the demo runs `runTurn` and its tools in the browser with `demoModel()`, which sends only the model calls to `POST /api/demo/assistant`. The proxy owns the API key and every request parameter (model, system prompt, tools), so it can't be used as a free general Claude endpoint. Because the browser writes the message history, the caps that matter are on spend, not on trust:
   - `begin` opens one request: 3 per visitor per day (an HMAC of the IP, never the IP itself).
   - The first model step of a request counts it toward 20 per day in total, so opening requests without using them can't lock other visitors out.
   - Every step first checks a **daily token budget** across all visitors: 1M input tokens (weighted as billed: cache writes 1.25×, cache reads 0.05×) and 100k output tokens. At Sonnet 5.5's list prices that is at most about $3 a day. Each step's output is capped at 8,000 tokens, a request at 20 steps and one title, and the User's text at 2,000 characters (checked in the browser first, so a long paste costs nothing).
   - All four limits can be changed with `DEMO_ASSISTANT_*` variables (`.env.example`); 0 turns the demo Assistant off. Counts live in `demo_requests` (migration 0011) in production and in memory in development.

## Cost estimate for about 10 Users

| Item | Start (free tiers) | When friends depend on it |
|---|---|---|
| Vercel | $0 (Hobby) | $0, or $20/month (Pro) if it becomes a paid product |
| Supabase | $0 (Free) | $25/month (Pro: daily backups, never paused) |
| Resend | $0 | $0 |
| Sentry | $0 | $0 |
| Domain (optional) | about $1/month (.com) | about $1/month |
| Claude API | about $15–60/month | about $15–60/month |
| **Total** | **about $15–60/month** | **about $40–85/month** |

How the Claude estimate was made (revised 2026-10-02): Sonnet 5.5 costs $2 per million input tokens, $10 per million output tokens and $0.20 per million cached input tokens; Haiku 4.5 costs $1 and $5. For one **User** at about five messages a day this is about $5 a month (a small request about $0.015, writing 20 Vocabulary **Notes** about $0.07). The estimates below were made with the older $3 / $15 assumption, so they run high.

- A normal **Chat** request (about 8,000 input tokens with caching and about 1,500 output tokens) costs about $0.05.
- A request with a 20-page PDF costs about $0.15–0.25.
- 10 **Users** × 2–3 requests a day on average is about 600–900 requests a month, which is about $30–60.
- A heavy month (10 requests a day each) is about $150–200. Set a monthly spend limit in the Anthropic console (for example $75) as a hard stop, and start the default **Usage Limit** at 20 requests a day.

The Claude API is the only cost that grows with use. Everything else stays free or fixed at this size.

## Data model (rough)

Postgres tables, named after CONTEXT.md terms. Every table that holds **User** data has a `user_id` column, and every query filters by it. All IDs are UUIDs, and all times are stored in UTC.

| Table | CONTEXT.md term | Main columns |
|---|---|---|
| `users` | **User**, **Admin**, **Usage Limit** | `id` (same as the Supabase Auth user), `email`, `name`, `role` (`admin` / `user`), `ui_language` (`th` / `en`), `time_zone` (default `Asia/Bangkok`), `usage_limit` (per day) |
| `invite_links` | **Invite Link** | `token_hash`, `created_by`, `used_by`, `used_at`, `expires_at` |
| `decks` | **Deck**, **Subdeck** | `user_id`, `parent_id` (empty for a top-level **Deck**), `name` (one part only; the full `A::B::C` name is built from the parents), `new_per_day` (20), `reviews_per_day` (200), `production` (true: Vocabulary **Notes** in it have **Production**; changing it updates the **Notes** already there). Unique on (`user_id`, `parent_id`, `name`). |
| `notes` | **Note**, **Note Type** | `user_id`, `deck_id`, `note_type` (`basic` / `basic_reversed` / `vocabulary`; defined in code, not in a table), `fields` (JSON, cleaned HTML; `front`, `back` for Basic, and `word`, `part_of_speech`, `pronunciation`, `past_tense`, `past_participle`, `meaning_th`, `meaning`, `example`, `collocations`, `mnemonic`, `image` for Vocabulary, plus `add_production`), `anki_guid` (to match Anki on import and export), `updated_at` |
| `cards` | **Card**, **Sibling**, **Due** | `note_id`, `user_id`, `ord` (0 = front→back, 1 = back→front), FSRS state from `ts-fsrs` v5: `state`, `due`, `stability`, `difficulty`, `elapsed_days`, `scheduled_days`, `learning_steps`, `reps`, `lapses`, `last_review`; `suspended`. Index on (`user_id`, `due`). The **Deck** comes from the **Note**, so **Siblings** always share a **Deck**. |
| `review_logs` | **Review Log**, **Review**, **Rating** | `card_id`, `user_id`, `rating` (1–4 = Again, Hard, Good, Easy), `state`, `due`, `stability`, `difficulty`, `elapsed_days`, `last_elapsed_days`, `scheduled_days`, `learning_steps`, `duration_ms`, `reviewed_at`, `origin` (`app` / `anki_import`). As in `ts-fsrs`, the schedule columns hold the values from *before* the **Review**, except `due` (the time of the last scheduling), so `card_due` keeps the **Card**'s due time before it (2026-10-02); with these, Undo restores a **Card** exactly. |
| `tags`, `note_tags` | **Tag** | `tags`: `user_id`, `name` (unique per **User**). `note_tags`: `note_id`, `tag_id` |
| `media`, `note_media` | **Media** | `media`: `user_id`, `sha256`, `file_name`, `mime_type`, `size`, `storage_path`. The same image is stored once per **User**. `note_media` links images to **Notes**. |
| `share_links` | **Share Link** | `token` (18 random bytes, stored as is so the owner can copy the link again), `deck_id` (one link per **Deck**), `user_id`, `enabled` (turning it off keeps the row, so turning it on brings back the same link), `copies`, `created_at`. Built 2026-10-02. |
| `chats`, `chat_messages` | **Chat** | `chats`: `user_id`, `title` (written by Haiku). `chat_messages`: `chat_id`, `role`, `content` (JSON: text and tool calls), `model`, `input_tokens`, `output_tokens` |
| `suggestions` | **Suggestion** | `chat_id`, `message_id`, `user_id`, `kind` (`delete_note`, `delete_deck`, `delete_tag`), `target_id`, `target_updated_at` (to spot out-of-date **Suggestions**), `status` (`pending` / `accepted` / `rejected` / `out_of_date`) |
| `assistant_changes` | **Undo** | `message_id`, `user_id`, `seq` (order applied), `kind` (`create_note`, `edit_note`, `move_note`, `tag_note`, `untag_note`, `create_deck`, `rename_deck`, `move_deck`, `rename_tag`), `target_id`, `before` (JSON, null for creates), `after_version`, `undone_at` |
| `assistant_usage` | **Usage Limit** (today's count) | Primary key (`user_id`, `day`), `requests`, `input_tokens`, `output_tokens` |
| `demo_requests` | Public demo's Assistant limits | `visitor_hash` (HMAC of the IP), `day`, `steps`, `titled`, `input_tokens`, `output_tokens`; rows older than two days are deleted as new requests come in |
| `deck_package_imports` | **Deck Package** | `user_id`, `file_name`, `status`, `counts` (JSON), `warnings` (JSON: skipped audio, skipped **Note Types**) |

Rules the code applies:

- **Leech**: after 8 lapses (Anki's default), and again every 4 lapses after that, the **Note** gets the `leech` **Tag**, as in Anki.
- **Due**: a review **Card** is **Due** for the whole study day its due time falls in (the day starts at 4:00 local time); a learning **Card** is **Due** when its time has passed, with Anki's 20-minute learn-ahead. Only the studied **Deck**'s daily limits apply for now (Anki v3 also caps each **Subdeck**).
- **Fuzz**: FSRS interval fuzz is on, as in Anki, so **Siblings** and same-day **Cards** don't all come back on the same day.
- The pure logic for all of the above lives in `src/lib/core/`, with tests.
- Studying a **Deck** loads the **Due** **Cards** of the **Deck** and all its **Subdecks** (one recursive query), and applies the daily new and review limits by counting today's `review_logs` rows.
- Search inside **Notes** (Browse, 2026-10-02) speaks a small part of Anki's search syntax (`deck:`, `tag:`, `is:new` / `is:due` / `is:suspended`, quotes, `-`) and matches words with `ILIKE` on each field with its HTML tags stripped, which works for Thai because it needs no word splitting. It scans the **User**'s **Notes** on every search: fine for a few thousand, the first thing to slow down past about 10,000. The fix then is a plain-text `search_text` column written on save with a `pg_trgm` GIN index (which also decodes entities, so `&` finds `&amp;`).
- **Media** (built 2026-10-02): the browser shrinks a picture to 1600 px on its long side as JPEG (quality 0.85; GIFs kept as they are) and sends it to a Server Action (body limit 3 MB). The server reads the type from the file's first bytes (JPEG, PNG, WebP, GIF only; never SVG), refuses more than 2 MB, and names the file by the first 20 hex digits of its SHA-256, so the same picture is stored once per **User**, at `<user id>/<name>` in the private `media` bucket. A field stores it as Anki does, `<img src="<name>">`. On screen the name becomes `/media/<name>`, a route that checks the session, finds the **User**'s own image and redirects to a signed URL valid for an hour (the browser keeps the redirect 50 minutes).
- A Content-Security-Policy `img-src 'self' data: blob: <Supabase>` stops a field from loading a picture from anywhere else (ADR 0006: a hidden instruction can't make a **Card** call out). Imported pictures from other websites therefore don't show, and one pasted from a website is dropped when the field is saved. Every upload is redrawn in the browser, so camera data (EXIF, GPS) never leaves the phone.
- Pictures are not deleted with their **Note** yet; `note_media` is unused. A cleanup job (find names no field uses any more, delete those files) goes with the `sources` cleanup before going live. At about 200 KB a picture, the free 1 GB holds about 5,000.
- **Share Links** (built 2026-10-02): opening `/share/<token>` needs an account (a signed-out visitor signs in and the callback brings them back; a Share Link never signs anyone up). "Add to my Decks" copies the shared **Deck** and its **Subdecks** as a new top-level **Deck** ("Name (2)" when the name is taken), every **Note** with its **Tags** (not "leech") and pictures (Storage copies into the new owner's folder, done before the database transaction), as new **Cards**; no **Review Log**, no link back.
- Hand edits in Browse bump versions like the **Assistant**'s do: moving **Notes** bumps the **Decks** they left and joined, and tagging bumps the **Tag**, so a pending delete **Suggestion** sees the change (ADR 0006).
- Row Level Security is turned on for every table with no policies. The browser never talks to the database directly (only our server does, through Drizzle), so the public Supabase key cannot read anything.

## Top 5 technical risks

1. **`.apkg` import is messy.** Anki has three collection formats (`collection.anki2`, `.anki21`, and `.anki21b`, which is zstd-compressed with a protobuf media list). Many shared decks also use **Note Types** other than "Basic", and older decks have no FSRS state.
   *Mitigation:* Build a test set of real **Deck Packages** exported from current Anki, both normal and "support older Anki versions". Read FSRS state from the card's data when it exists, and otherwise replay the **Review Log** through `ts-fsrs`. Skip audio with a clear warning report. Import other non-Cloze **Note Types** as "Basic": the first field becomes `front`, and the remaining fields are joined into `back` with line breaks. Skip Cloze **Notes** with a warning (decided 2026-09-30). Such **Notes** export back to Anki as "Basic", not as their original type. **Vocabulary** exports as its own Anki **Note Type** with a fixed ID and the Production layout inside `{{#add_production}}`; Anki templates can't blank a word, so export wraps it in `<b>` and the Production layout hides `b` with CSS. Import recognizes our own Vocabulary type by its field names instead of turning it into "Basic". Run a small import spike during milestone 1 to prove the data model against real data early.

2. **AI cost gets out of control.** A **Usage Limit** counts requests, but a 50-page PDF costs about 10 times more than a short question, and tool loops can repeat.
   *Mitigation:* A page limit on PDFs (for example 30 pages), at most 20 tool steps (write tools take lists, so a big reorganization stays within that), prompt caching, Haiku for small tasks, a monthly spend limit in the Anthropic console, and saved token counts per request so the **Admin** sees the spend.

3. **Unsafe content and data leaks between Users.** **Note** fields are HTML. They come from imports, the **Assistant** and **Share Links**, so one bad field could run scripts in a friend's browser. A PDF could also contain hidden instructions (prompt injection) that push the **Assistant** toward harmful changes.
   *Mitigation:* Clean all HTML on the server with an allowlist before saving. Read and write tools take the **User** ID only from the session, so the worst a hidden instruction can do is change the **User**'s own **Notes** and **Decks**, which **Undo** reverses. Its deletes are reversed by the same **Undo**, **Review Log** included; a whole **Deck**, and any delete in a **Chat** that has had a **Source** attached, needs an accepted **Suggestion**. It cannot touch a **Card**'s schedule. Add tests that check one **User** cannot read another **User**'s **Decks**.

4. **Date and time zone bugs.** "Today" drives three things: **Due** **Cards**, the daily new and review limits, and the **Usage Limit** reset at midnight. The server runs in UTC, while the **Users** are in Thailand.
   *Mitigation:* Store the **User**'s time zone, and do all "which day is it" logic in one module tested with a fake clock. Leave FSRS maths to `ts-fsrs`. Follow Anki's rule that a new study day starts at 4:00 local time, and reset the **Usage Limit** at local midnight as the requirements say.

5. **Free-tier limits.** The Supabase free plan has no backups and pauses a project after 7 days without use. Vercel limits a request body to 4.5 MB. Supabase's built-in email sends almost nothing.
   *Mitigation:* A nightly `pg_dump` backup from GitHub Actions from day one. Move to Supabase Pro ($25/month) as soon as friends have real study history. Send big files straight to storage with signed upload URLs, and parse **Deck Packages** in the browser. Use Resend for email.

## Build order: first milestone

**Goal:** the **Admin** invites two friends, and all three study their own **Decks** every day for a week. No **Assistant** and no import yet. The loop "write **Notes** → study → come back tomorrow" has to feel solid first.

Steps 1–4 do not need the finished design, so they can start now, alongside the design work.

1. **Set up (day 1).** Git repo, Next.js + TypeScript, lint, Vitest, GitHub Actions, and Supabase and Vercel projects in Singapore. Environment variables, Sentry, and the nightly backup. Deploy an empty page to production on day 1.
2. **Database schema.** Drizzle migrations for `users`, `invite_links`, `decks`, `notes`, `cards`, `review_logs`, `tags`, `note_tags` and `media`. Turn Row Level Security on.
3. **Auth.** Google and magic link through Supabase Auth, the **Invite Link** check on first sign-in, and the first **Admin** set by an environment variable (email address).
4. **Core logic, test-first, no UI.** **Note** → **Cards** for every **Note Type** (Vocabulary added 2026-10-02: **Production** only when `add_production` is set, and the Example blank); the **Deck** tree and `::` names; FSRS scheduling with `ts-fsrs`; daily limits; **Leech** rule; the "today" time module; HTML cleaning. Also the `.apkg` spike: read one real **Deck Package** into these tables in a test.
5. **i18n skeleton.** `next-intl` with Thai and English files, so every screen uses message keys from the first screen onward.
6. **Screens from the design.** Put in the design tokens, then build the **Deck** list with **Subdecks**, the **Note** editor (Tiptap) with **Media** upload, and **Tags**.
7. **Study Session.** Show the **Due** **Cards**, reveal the answer, give a **Rating**, and save the **Review Log**.
8. **Admin page.** Create **Invite Links**, list **Users**, and change **Usage Limits** (ready for milestone 2).
9. **Ship to friends.** Invite two people, watch Sentry, and fix what they report.

**After milestone 1:** Milestone 2 is the **Assistant** (**Chat**, read and write tools, **Undo**, delete **Suggestions**, **Usage Limit**, **Sources**). Milestone 3 was `.apkg` import; it was cut from the first version on 2026-10-02 (docs/requirements.md), so next is going live, then **Share Links**.
