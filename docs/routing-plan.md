# Routing plan: URL paths for KhuenJai

Status: **built** (2026-12-20). Written and decided the same day (section 7); section 8 lists where the build differs from the plan.

## 1. Summary

- Give the signed-in app its own home path, **`/decks`**, so **`/`** becomes the public homepage only. Anki calls this screen "Decks", and AnkiWeb uses the same path (`ankiweb.net/decks`). Duolingo splits its site the same way (`/` and `/learn`).
- A signed-in person who opens `/` gets a **307** (temporary) redirect to `/decks`, sent from the existing proxy. This lets `/` stay a static page that loads fast for recruiters.
- Nest the study screen under its resource: `/study/[deckId]` → **`/decks/[deckId]/study`**. Move Chats from a query string into the path: `/assistant?chat=<id>` → **`/assistant/[chatId]`**. Old addresses get **308** (permanent) redirects.
- **Never move** `/share/[token]`, `/invite/[token]`, `/auth/callback` or `/media/[name]`. Links already sent and the URLs registered in Supabase keep working, and nothing has to be changed by hand.
- Add one **return-to** for every private page: `/sign-in?next=/decks/…/study`. Today only Share Links bring you back after sign-in.
- Indexing: only `/` and `/demo` may be indexed. Every other page stays `noindex` (the fail-safe default stays in the root layout). Add `robots.ts` and `sitemap.ts`.
- The demo copies the app's paths under `/demo/…` (`/demo/decks/[deck]/study`, `/demo/browse`, `/demo/assistant`), so each demo screen has its own link to share.

## 2. Current routes

All page and route files are under `src/app/`. "Private" means the page calls `requireUser()` in `src/lib/auth/session.ts`.

| Path | File | What it is | Who can see it | Problems found |
|---|---|---|---|---|
| `/` | `(home)/page.tsx` | Home: Due today and the Deck route map | Private | **A.** The homepage will also live at `/`, so one URL shows two different pages depending on a cookie. **H.** The route group is `(home)`, but its components sit in the folder `home/`, which looks like a route. |
| `/sign-in` | `sign-in/page.tsx`, `actions.ts` | Google and magic-link sign-in. Takes `?error=`, `?sent=`, `?invited=1` | Public | When already signed in, it always sends you to `/` (line 23). It ignores where you wanted to go. |
| `/sign-out` | `sign-out/route.ts` | POST only. Sends you to `/sign-in` with a 303 | Anyone | Fine. With a homepage, `/` is the more usual place to land after signing out. |
| `/auth/callback` | `auth/callback/route.ts` | Exchanges the code for a session and checks the Invite Link | Anyone | Registered in Supabase's Redirect URLs (README line 67). **Must not move.** |
| `/invite/[token]` | `invite/[token]/route.ts` | Saves the Invite Link token in the `kj-invite` cookie, then goes to `/sign-in?invited=1` | Anyone | Links were already sent. **Must not move.** |
| `/share/[token]` | `share/[token]/page.tsx` | A Share Link: shows the shared Deck, with "Add to my Decks" | Private (signs you in first) | Links were already sent. **Must not move.** |
| `/share/[token]/sign-in` | `share/[token]/sign-in/route.ts` | Saves the Share Link in the `kj-return` cookie, then goes to `/sign-in` | Anyone | **B.** This helper exists only because Share Links are the one page that gets a return-to. |
| `/browse` | `browse/page.tsx` | Browse, with `?q=`, `?sort=`, `?n=` | Private | Fine: it uses Anki's term, and the query holds a search, not a resource. |
| `/notes/new` | `notes/new/page.tsx` | Add a Note (the `A` key in `AddShortcut.tsx`) | Private | Close always goes to `/`. |
| `/notes/[id]` | `notes/[id]/page.tsx` | Edit a Note. `?from=` sets where Close goes | Private | **C.** It has its own return-path check (`safeReturnTo`, lines 19–22), which duplicates `safeReturnPath` in `src/lib/auth/cookies.ts`. |
| `/study/[deckId]` | `study/[deckId]/page.tsx` | A Study Session for a Deck and its Subdecks | Private | **D.** The path starts with a verb, while Notes start with the resource (`/notes/[id]`). Decks have no path of their own. |
| `/assistant` | `assistant/page.tsx` | The Assistant. `?chat=<id>` opens a Chat, `?chat=new` opens a blank one | Private | **E.** Which Chat is open is kept in a query string, while Notes use a path segment. |
| `/settings` | `settings/page.tsx` | Settings | Private | Fine. |
| `/admin` | `admin/page.tsx` | Invite Links and Usage Limits | Admin only (404 for everyone else) | Fine. |
| `/media/[name]` | `media/[name]/route.ts` | Redirects (302) to a signed Storage URL for one image | The image's owner (404 for everyone else) | Fine. Note fields store only `<img src="name">`, so the path is added when the Note is shown. Keep it. |
| `/api/assistant` | `api/assistant/route.ts` | Streams Assistant replies | Private | Fine. |

Problems that affect every route:

- **F. Most private pages have no return-to after sign-in.** `requireUser()` redirects to a bare `/sign-in` (`session.ts:27`). `safeReturnPath` accepts only `/share/…` (`cookies.ts:18`). The "signed out" message in a Study Session links to a bare `/sign-in` (`StudySession.tsx:438`). If a session expires mid-study, you sign in and land on Home.
- **G. The whole site is `noindex, nofollow`** (`layout.tsx:16`). That is right for the app but wrong for the homepage and the demo. There is no `robots.txt`, no sitemap and no `metadataBase`.
- **I. About 30 paths are typed out by hand, and no tool checks them.** For example `revalidatePath("/")` appears in 5 action files (`assistant`, `browse`, `notes`, `share`, `study`), and `"/"` is the Home link in `AppShell.tsx`, `StudySession.tsx` (3 places), `SharedDeckView.tsx` and `notes/new/page.tsx`. A rename that misses one fails silently.
- No PWA manifest exists yet (`public/` is empty, and there is no `manifest.ts`). `scripts/screenshots.ts` uses `/`, `/browse` and `/assistant`.

## 3. What other products do

| Product | Marketing page | Signed-in home | How a resource's URL looks | Source |
|---|---|---|---|---|
| AnkiWeb | `ankiweb.net/` | `ankiweb.net/decks` | Study is on a separate host (`ankiuser.net/study`). Shared decks are at `/shared/info/<id>`. `robots.txt` blocks only the shared-deck listing and downloads | [forum][anki-forum]; live `robots.txt` checked 2026-12-20 |
| Duolingo | `/` (canonical `/`) | `/learn` (canonical `/learn`) | One path per app area | `<link rel=canonical>` on both pages, checked 2026-12-20 |
| GitHub | `/` when signed out | `/` when signed in (also `/dashboard`) | `/<owner>/<repo>/issues/<n>`. Login keeps where you were going: `/login?return_to=…` | `curl github.com/dashboard` → 302 to `/login?return_to=…` |
| Linear | `linear.app` | `linear.app/<workspace>` | `/issue/ENG-123/<title-slug>`: the slug is optional, and old URLs keep working when an issue moves | [changelog][linear] |
| Notion | `notion.com` (`notion.so` redirects there when signed out) | App on `notion.so` | `notion.so/<Title>-<32-hex id>`: the ID is the key, and the title is decoration | [API page object][notion] |
| Quizlet | `/` | not confirmed | `/<id>/<slug>-flash-cards/`, create at `/create-set` | [search results showing set URLs][quizlet] |

What these show:

1. Most split the homepage and the app home onto different paths (AnkiWeb, Duolingo, Notion). GitHub serves both at `/`, but it has a huge engineering team and its own caching.
2. The resource comes first, as a plural noun, and actions or sub-views are nested under it (`/repo/issues/12`). Microsoft's API guide gives the same rule: plural nouns for collections and a hierarchy for items ([Azure API design][azure]).
3. The stable ID is the key. A readable slug, where one is used, is optional, and old URLs keep working (Linear, Notion). Google prefers readable words, lowercase, hyphens and few parameters ([URL structure][g-url]).
4. Login carries a return-to parameter: GitHub uses `return_to`, and Supabase's own Next.js callback example uses `next` ([Supabase Google guide][sb-google]).

## 4. Proposed routes

| Old path | New path | Why |
|---|---|---|
| `/` (Home) | **`/decks`** | Anki's name for this screen and AnkiWeb's own path. It frees `/` for the homepage. Two route groups cannot both own `/` (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route-groups.md`, "Conflicting paths"). |
| `/` (signed out) | `/` homepage | Built in parallel. Can be static, because the signed-in redirect happens in the proxy before the page renders. |
| — | `/demo`, `/demo/decks/[deck]/study`, `/demo/browse`, `/demo/assistant` | Copies the real paths, so the demo teaches the real app and each screen can be linked from the README. Sample Decks use readable slugs (`ielts-vocabulary`), because the data is fixed and public. Align this with the demo PR. |
| `/study/[deckId]` | **`/decks/[deckId]/study`** | The resource comes first, like `/notes/[id]`. `/decks/[deckId]` is kept free for Anki's deck Overview screen later; until then it is a 404. |
| `/assistant?chat=<id>` | **`/assistant/[chatId]`** | One path per Chat, like `/notes/[id]` (and claude.ai's `/chat/<id>`). |
| `/assistant?chat=new` | **`/assistant/new`** | Same pattern as `/notes/new`. A static segment wins over `[chatId]`, and Chat IDs are UUIDs, so they never clash. |
| `/assistant` | `/assistant` (unchanged) | Still opens the latest Chat. |
| `/sign-in` | `/sign-in?next=<path>` | One return-to for every private page (problem F). |
| `/share/[token]/sign-in` | (redirect only) | Replaced by `/sign-in?next=/share/<token>`. |
| `/sign-out` → `/sign-in` | `/sign-out` → `/` | After signing out you see the homepage, as on GitHub and Linear. |
| `/notes/new`, `/notes/[id]?from=`, `/browse`, `/settings`, `/admin` | unchanged | Already resource-first and use Anki's terms. `?from=` stays as "where Close goes", which means something different from `?next=` ("where to go after signing in"). Both share one validator. |
| `/share/[token]`, `/invite/[token]`, `/auth/callback`, `/media/[name]`, `/api/assistant` | unchanged | Already sent to people, registered outside the code, or stored inside content. |

Conventions: lowercase, words joined with hyphens, plural nouns for collections, no trailing slash (Next.js already redirects `/x/` to `/x` with a 308: `.../05-config/01-next-config-js/trailingSlash.md`). Tokens and IDs keep their case and are never lowercased. Real Decks keep UUIDs, not slugs: names change, can contain `::` and Thai, and these pages are private, so a slug adds nothing for search engines.

**Indexing**

| Paths | Robots | How |
|---|---|---|
| `/`, `/demo` | `index, follow`, listed in the sitemap, with a canonical URL | Override `robots` in these pages' metadata. A nested segment's `robots` replaces the parent's (`.../04-functions/generate-metadata.md`, "Merging"). |
| `/demo/*` sub-pages | `noindex, follow` | Thin copies of `/demo`. |
| Everything else, including `/sign-in`, `/share/*` and `/invite/*` | `noindex, nofollow` (already the root default) | Keep the default in `layout.tsx` as the fail-safe, so a new page is private unless someone opts it in. |
| `robots.txt` | Allow `/`, disallow only `/api/`, point to the sitemap | Do **not** disallow app pages. A blocked page can still be indexed from links, because Google never sees its `noindex` ([Google: block indexing][g-noindex]). File: `.../01-metadata/robots.md` and `sitemap.md`. |

Vercel already adds `X-Robots-Tag: noindex` to preview deployments ([Vercel KB][vercel-noindex]).

## 5. Redirects

| From | To | Status | Mechanism (docs under `node_modules/next/dist/docs/01-app/`) |
|---|---|---|---|
| `/study/:deckId` | `/decks/:deckId/study` | 308 | `redirects()` in `next.config.ts`, `permanent: true` (`03-api-reference/05-config/01-next-config-js/redirects.md`). It runs before the filesystem. |
| `/assistant?chat=<id>` | `/assistant/<id>` (`new` → `/assistant/new`) | 308 | `permanentRedirect()` in `assistant/page.tsx` (`03-api-reference/04-functions/permanentRedirect.md`). Not `next.config`: there "query values … will be passed through to the redirect destination" (`redirects.md`), so the result would be the untidy `/assistant/<id>?chat=<id>`. |
| `/share/:token/sign-in` | `/sign-in?next=/share/:token` | 307 | `redirects()`, `permanent: false`. Temporary, so the route can be deleted later. |
| `/` when signed in | `/decks` | **307, never 308** | `NextResponse.redirect` in `src/proxy.ts` (`01-getting-started/16-proxy.md`; "Optimistic checks with Proxy" in `02-guides/authentication.md`). It depends on a cookie. Browsers cache a 308 forever, so a 308 here would lock a signed-out browser out of the homepage. |
| A private path when signed out | `/sign-in?next=<path+query>` | 307 | Proxy (an optimistic check on the claims it already reads), plus `requireUser()` → `redirect()` as the real check (`03-api-reference/04-functions/redirect.md`). |
| `/sign-in` when signed in | the `next` path, or `/decks` | 307 | `redirect()` in `sign-in/page.tsx`. |
| `/share/[token]`, `/invite/[token]`, `/auth/callback`, `/media/[name]` | — | — | No change. They must keep working forever. |

Why 308 and not 301: both are permanent to Google ([Google: redirects][g-redirects]). Next.js uses 308 because it keeps the request method (a 301 can turn a POST into a GET), as `redirects.md` explains. Return-to safety: accept only a same-site path that starts with one `/` (not `//` or `/\`), and reject `/auth/*` and `/sign-out`. This follows OWASP: use a helper that rejects non-local destinations, or map IDs to known paths ([OWASP][owasp]).

The `next` value travels through Google or the magic link inside the existing `kj-return` cookie, not inside `redirectTo`. The Supabase Redirect URLs list therefore stays exactly `…/auth/callback`. Supabase requires `redirectTo` to match that list and otherwise falls back to the Site URL ([Supabase redirect URLs][sb-redirect]).

## 6. Migration steps (for later, in this order)

Do this after the homepage and demo PRs are merged. Each step is one PR and is tested on a Vercel preview before merging.

1. **Turn on `typedRoutes: true`** in `next.config.ts` (`.../05-config/01-next-config-js/typedRoutes.md`) and fix any errors on today's paths. The build then catches every stale `href` and `router.push` in the next steps. `redirect()` and `revalidatePath()` still need a grep.
2. **One return-path helper.** Merge `safeReturnPath` (`src/lib/auth/cookies.ts`) and `safeReturnTo` (`src/app/notes/[id]/page.tsx`) into one function, with unit tests in `cookies.test.ts`. The sign-in page reads `?next=`, and the sign-in actions store it in `kj-return`. The callback already reads it. Point `StudySession.tsx:438` at `/sign-in?next=…`.
3. **Move Home to `/decks`.** Move `(home)/page.tsx` and `loading.tsx` to `(app)/decks/`, and `home/*` to `(app)/decks/_components/` (a private folder: `01-getting-started/02-project-structure.md`). Change every `"/"` that means Home: `AppShell.tsx` (nav and brand), `StudySession.tsx` (3 places), `SharedDeckView.tsx`, `notes/new/page.tsx`, the helper's fallback, `auth/callback` and `sign-in/page.tsx`. Change every `revalidatePath("/")` to `"/decks"` in the 5 action files. Update `scripts/screenshots.ts`.
4. **Proxy rules** in `src/proxy.ts`: signed in at `/` → 307 to `/decks`, unless the query has `home` (the "About KhuenJai" link, section 7); signed out on a private prefix → 307 to `/sign-in?next=`. Keep one list of public paths (`/`, `/demo`, `/sign-in`, `/auth`, `/invite`, `/share`) so the sign-in page can never redirect to itself in a loop. The page checks stay the real guard.
5. **Study under Decks:** add `(app)/decks/[deckId]/study/` and the 308 in `next.config.ts`. Update `RouteMap.tsx`, `StudyButton.tsx`, `AddCopy.tsx` and `StudySession.tsx:282` (its `from=`).
6. **Chats in the path:** add `/assistant/[chatId]` and `/assistant/new`, and add `permanentRedirect` for `?chat=`. Update `AssistantPanel.tsx` (lines 106 and 348) and `ChatRail.tsx:33`.
7. **Sign-out** goes to `/`. Remove `share/[token]/sign-in/route.ts` and add its 307.
8. **SEO files:** `app/robots.ts`, `app/sitemap.ts` (`/`, `/demo`), `metadataBase` from `NEXT_PUBLIC_SITE_URL`, and `index` overrides on `/` and `/demo`.
9. **Check** with curl on the preview. Each old path should return the expected status and `Location`. `/share/<token>` and `/invite/<token>` should still work while signed out and signed in. Test the sign-in round trip from a Share Link and from `/decks/<id>/study`. Then update the README and `docs/stack.md`.

**Risks**

- **Links already sent:** Share and Invite Links keep the same paths, so there is no risk. Add a test that fails if either path ever moves.
- **Supabase and Google:** no manual change is needed, because `/auth/callback` stays. Google's console holds only Supabase's own callback and the site's origin ([Supabase Google guide][sb-google]). If the owner ever renames the callback, add the new URL to Supabase's Redirect URLs **before** deploying, and keep the old one for at least an hour, while magic links already sent are still valid.
- **308s cannot be taken back:** browsers cache them. Use them only for the two moves above, and only after checking them on a preview.
- **A missed `revalidatePath`** leaves a stale Home after a Review. Step 1's typed routes do not catch this, so grep for `revalidatePath(` in step 3.
- **PWA:** none exists yet. When one is added, set `start_url: "/decks"` (`.../01-metadata/manifest.md`). An old phone shortcut to `/` still works through the proxy's 307.
- **A magic link opened in another browser** loses the `kj-return` cookie and lands on `/decks`. This is acceptable and works the same way today.

## 7. Decisions (owner, 2026-12-20)

1. **The signed-in home is `/decks`.** Anki's and AnkiWeb's name for this screen. The nav label can stay "Home".
2. **A signed-in person who opens `/` goes to `/decks`** (307 from the proxy), **with a way back to the homepage.** A common complaint about this pattern is that signed-in users can never see the homepage again ([Moz Q&A][moz-home], [Ahmad Awais][awais-home]), and the owner is always signed in. So the menu gets an **"About KhuenJai"** link to `/?home`: the proxy skips the redirect when `home` is in the query. `/` keeps `<link rel=canonical href="/">`, so search engines see one page. The check stays on the server, so the homepage never flashes first.
3. **Chats move to `/assistant/[chatId]` and `/assistant/new` now** (step 6). Claude uses `/chat/<id>` and `/new`, and ChatGPT uses `/c/<id>` ([path spec][llm-paths], [Claude support][claude-links]), and it matches `/notes/[id]` and `/notes/new`.
4. **The demo copies the app's paths under `/demo`.** Both are built from one shared paths module, so when step 3 and step 5 move the app's paths, the demo's move with them (`/demo/study/<deck>` today, `/demo/decks/<deck>/study` after). Reloading a demo page restarts the sample data, and the demo banner says so.

**Resulting map**

```
Signed out                       Signed in
/              homepage          /                 -> /decks (307)
/demo          demo Home         /?home            homepage ("About KhuenJai")
/demo/browse                     /decks            Board
/demo/assistant                  /decks/<id>/study Study Session
/sign-in?next=<page>             /browse, /settings, /admin
                                 /assistant/<id>, /assistant/new
                                 /notes/<id>, /notes/new

Never move: /share/<token>, /invite/<token>, /auth/callback, /media/<name>
Old links:  /study/<id> -> /decks/<id>/study (308), /assistant?chat=<id> -> /assistant/<id> (308)
```

## 8. As built (2026-12-20)

All nine steps of section 6 landed in one PR. Where the build differs from the plan:

- **Folders.** No `(app)` route group: the app's pages already sit at the top of `src/app`. The Board's components moved from `src/app/home/` to `src/app/decks/`, next to their page, as Browse does. The Study Session's components stay in `src/app/study/`, which no longer has a page, so `/study/<id>` only redirects.
- **Chats** use one optional catch-all page, `src/app/assistant/[[...chat]]/page.tsx`, for `/assistant`, `/assistant/new` and `/assistant/<id>` (the demo has the same under `/demo`). A path that is neither `new` nor a Chat id, or a Chat that doesn't exist, is a 404.
- **The panel follows the URL.** New Chat and a first message change the URL with `history.replaceState`, not a navigation, so the router still holds the last page it rendered. A link back to that Chat was then no navigation at all, and the panel stayed blank. The panel now opens the Chat the URL names when the URL changes (not when its own state does, or New Chat would reopen the old Chat), and drops a Chat that loads after the URL moved on (`AssistantPanel.tsx`).
- **`/` is not static.** It reads the language cookie (next-intl) and, for the top bar, whether a session cookie exists ("Open my Decks" instead of "Sign in" at `/?home`).
- **"About KhuenJai"** is a link in Settings, so it is reachable on phones too.
- **Paths are typed.** `src/lib/paths.ts` returns `Route`; `paths.test.ts` checks every path it builds against the folders in `src/app`. Literal `href`s are checked by `typedRoutes`, which found one stale link (`AddCopy.tsx`, `/study/<id>`). `"/"` is still a valid route, so a missed Home link would not fail the build: all of them were found by grep.
- **One return-path check**, `safeReturnPath` in `src/lib/auth/cookies.ts`, for `?next=` and `?from=`. It also refuses `.`/`..` segments (the URL parser would turn `/..//evil` into `//evil`, another site) and `/sign-in`, `/sign-out`, `/auth` and `/api` as places to land.
- **The proxy redirects page loads only** (GET and HEAD without a `Next-Action` header). A Server Action is a POST to the page's own path; redirected, it would fail as an unexpected response instead of reporting "signed out" itself.

[anki-forum]: https://forums.ankiweb.net/t/questions-about-https-ankiweb-net-decks-and-https-ankiuser-net-study/33292
[linear]: https://linear.app/changelog/2020-02-03-automated-google-sheets-export
[notion]: https://developers.notion.com/reference/page
[quizlet]: https://quizlet.com/778599344/httpsquizletcomcreate-set-flash-cards/
[azure]: https://learn.microsoft.com/en-us/azure/architecture/best-practices/api-design
[g-url]: https://developers.google.com/search/docs/crawling-indexing/url-structure
[g-redirects]: https://developers.google.com/search/docs/crawling-indexing/301-redirects
[g-noindex]: https://developers.google.com/search/docs/crawling-indexing/block-indexing
[vercel-noindex]: https://vercel.com/guides/are-vercel-preview-deployment-indexed-by-search-engines
[sb-google]: https://supabase.com/docs/guides/auth/social-login/auth-google
[sb-redirect]: https://supabase.com/docs/guides/auth/redirect-urls
[owasp]: https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html
[moz-home]: https://mozdev.nodebb.com/community/q/post/290063
[awais-home]: https://ahmadawais.com/home-shortcut
[llm-paths]: https://tomzxcode.github.io/llm-conversations-viewer/docs/spec/platform-integration
[claude-links]: https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link
