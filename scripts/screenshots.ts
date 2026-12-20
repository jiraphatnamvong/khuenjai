/**
 * Takes the README screenshots with a made-up demo account and made-up cards
 * on the LOCAL Supabase. It never reads production: every Supabase and
 * database value comes from `supabase status`, and .env.local is ignored.
 *
 *   npx supabase start       local Supabase (Docker)
 *   npm run screenshots      migrates, seeds, builds, serves on :3100, shoots
 *
 * Each run deletes and recreates demo@example.com (its data goes with it),
 * with a random password that is never printed or stored. It leaves a build
 * made for the local stack in .next: run `npm run build` before `npm start`.
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { chromium, type BrowserContextOptions, type Page } from "@playwright/test";

const root = path.resolve(__dirname, "..");
const OUT = path.join(root, "docs", "screenshots");
const PORT = 3100;
const APP = `http://localhost:${PORT}`;
const EMAIL = "demo@example.com";

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

// ── Local Supabase only ───────────────────────────────────────────────────
const statusText = (() => {
  try {
    return execSync("npx supabase status -o env", { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString();
  } catch {
    return fail("Local Supabase isn't running. Start it with `npx supabase start`.");
  }
})();
const local = (key: string) => statusText.match(new RegExp(`^${key}="?([^"\\r\\n]+)`, "m"))?.[1] ?? "";
const SUPABASE_URL = local("API_URL");
const DB_URL = local("DB_URL");
const PUBLISHABLE = local("PUBLISHABLE_KEY");
const SECRET = local("SECRET_KEY");
const isLocalHost = (url: string) => ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
if (!SUPABASE_URL || !DB_URL || !PUBLISHABLE || !SECRET) fail("Could not read the local Supabase keys.");
if (!isLocalHost(SUPABASE_URL) || !isLocalHost(DB_URL)) fail(`Not a local Supabase: ${SUPABASE_URL}. Refusing.`);

// Every value the app reads, set before anything loads .env.local: Next.js
// and dotenv never overwrite a variable that is already set.
const env: NodeJS.ProcessEnv = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE,
  SUPABASE_SECRET_KEY: SECRET,
  DATABASE_URL: DB_URL,
  ADMIN_EMAIL: EMAIL,
  NEXT_PUBLIC_SITE_URL: APP,
  // Only so the Assistant page shows its normal layout. Nothing sends a request.
  ANTHROPIC_API_KEY: "demo-key-not-used",
};
Object.assign(process.env, env);

const run = (command: string) => execSync(command, { cwd: root, env, stdio: "inherit" });

async function auth(pathname: string, init: { method?: string; key?: string; body?: unknown } = {}) {
  const key = init.key ?? PUBLISHABLE;
  const res = await fetch(`${SUPABASE_URL}${pathname}`, {
    method: init.method ?? "GET",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) fail(`${init.method ?? "GET"} ${pathname}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const daysAgo = (days: number, hour = 20) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d;
};

async function seed(userId: string) {
  // Loaded only now, so they see the local values above.
  const { getDb } = await import("@/db");
  const { ensureUser } = await import("@/lib/auth/invites");
  const { createDeckPath } = await import("@/lib/data/decks");
  const { createNote } = await import("@/lib/data/notes");
  const { recordReview } = await import("@/lib/data/study");
  const assistant = await import("@/lib/data/assistant");
  const { notes, users } = await import("@/db/schema");
  const { and, eq } = await import("drizzle-orm");
  const db = getDb();

  // users.id is the Auth id but not a foreign key to it, so the old demo row
  // (and its decks, cards and chats, by cascade) goes here.
  await db.delete(users).where(eq(users.email, EMAIL));

  const created = await ensureUser(db, { id: userId, email: EMAIL, name: "Demo" }, { adminEmail: EMAIL });
  if (!created.ok) fail("Could not create the demo user row.");
  await db.update(users).set({ uiLanguage: "en" }).where(eq(users.id, userId));

  const vocab = await createDeckPath(db, userId, "English::IELTS Vocabulary");
  const algo = await createDeckPath(db, userId, "Computer Engineering::Algorithms");
  const nets = await createDeckPath(db, userId, "Computer Engineering::Networking");

  const words = [
    { word: "mitigate", part_of_speech: "verb", pronunciation: "/ˈmɪt.ɪ.ɡeɪt/", meaning_th: "ลดผลกระทบ, บรรเทา", meaning: "to make something less harmful or serious", example: "Planting trees can <b>mitigate</b> the effects of flooding." },
    { word: "trade-off", part_of_speech: "noun", pronunciation: "/ˈtreɪd.ɒf/", meaning_th: "การแลกเปลี่ยนได้อย่างเสียอย่าง", meaning: "a balance between two things you cannot have at the same time", example: "There is a <b>trade-off</b> between speed and accuracy." },
    { word: "ubiquitous", part_of_speech: "adjective", pronunciation: "/juːˈbɪk.wɪ.təs/", meaning_th: "มีอยู่ทุกหนทุกแห่ง", meaning: "seeming to be everywhere", example: "Smartphones are now <b>ubiquitous</b> in Bangkok." },
    { word: "deteriorate", part_of_speech: "verb", pronunciation: "/dɪˈtɪə.ri.ə.reɪt/", meaning_th: "แย่ลง, เสื่อมลง", meaning: "to become worse", example: "Air quality tends to <b>deteriorate</b> in the dry season." },
    { word: "feasible", part_of_speech: "adjective", pronunciation: "/ˈfiː.zə.bəl/", meaning_th: "เป็นไปได้, ทำได้จริง", meaning: "possible to do easily or conveniently", example: "Is it <b>feasible</b> to finish the project by Friday?" },
    { word: "allocate", part_of_speech: "verb", pronunciation: "/ˈæl.ə.keɪt/", meaning_th: "จัดสรร", meaning: "to give something to someone as their share", example: "We need to <b>allocate</b> more time to testing." },
    { word: "inevitable", part_of_speech: "adjective", pronunciation: "/ɪˈnev.ɪ.tə.bəl/", meaning_th: "หลีกเลี่ยงไม่ได้", meaning: "certain to happen", example: "Some delay was <b>inevitable</b>." },
    { word: "scrutinise", part_of_speech: "verb", pronunciation: "/ˈskruː.tɪ.naɪz/", meaning_th: "ตรวจสอบอย่างละเอียด", meaning: "to examine something very carefully", example: "The committee will <b>scrutinise</b> every proposal." },
  ];
  const vocabCards = [];
  for (const fields of words) {
    const { cards } = await createNote(db, { userId, deckId: vocab.id, noteType: "vocabulary", fields, tags: ["ielts"], now: daysAgo(12) });
    vocabCards.push(...cards);
  }

  const algoNotes = [
    ["Time complexity of binary search?", "O(log n): each step halves the search range."],
    ["When does quicksort hit its worst case?", "When the pivot is always the smallest or largest item: O(n²)."],
    ["What does Dijkstra's algorithm need from edge weights?", "They must be non-negative."],
    ["Merge sort: stable or not?", "Stable, and O(n log n) in every case, but needs O(n) extra memory."],
    ["What is a heap's insert cost?", "O(log n): add at the end, then sift up."],
    ["BFS vs DFS: which finds the shortest path in an unweighted graph?", "BFS, because it visits nodes in order of distance."],
  ];
  const algoCards = [];
  for (const [front, back] of algoNotes) {
    const { cards } = await createNote(db, { userId, deckId: algo.id, noteType: "basic", fields: { front, back }, tags: ["midterm"], now: daysAgo(9) });
    algoCards.push(...cards);
  }
  for (const [front, back] of [
    ["TCP", "Reliable, ordered delivery with a handshake and retransmission."],
    ["UDP", "Connectionless: no handshake, no retransmission, low overhead."],
  ]) {
    await createNote(db, { userId, deckId: nets.id, noteType: "basic_reversed", fields: { front, back }, now: daysAgo(3) });
  }

  // A little history, so the decks show Learning and Review counts.
  for (const [i, card] of [...vocabCards.slice(0, 8), ...algoCards.slice(0, 4)].entries()) {
    await recordReview(db, { userId, cardId: card.id, rating: 3, now: daysAgo(10, 19) });
    await recordReview(db, { userId, cardId: card.id, rating: i % 3 === 0 ? 2 : 3, now: daysAgo(i % 2 ? 4 : 7, 19) });
  }

  // One Assistant request, saved the way a real one is: the request, the
  // changes it made (so Undo works), one delete it only suggested, its reply.
  const chat = await assistant.createChat(db, { userId, now: daysAgo(0, 9) });
  await assistant.setChatTitle(db, { userId, chatId: chat.id, title: "TCP vs UDP lecture" });
  const { turnId } = await assistant.startTurn(db, {
    userId,
    chatId: chat.id,
    text: "Make cards for the key ideas in this lecture, and put them in Computer Engineering::Networking. My old TCP and UDP cards can go if the new ones cover them.",
    source: { kind: "pdf", name: "Lecture 7 - Transport Layer.pdf", pages: 24 },
    now: daysAgo(0, 9),
  });
  await assistant.assistantCreateNotes(db, {
    userId,
    turnId,
    now: daysAgo(0, 9),
    notes: [
      ["What does the TCP three-way handshake exchange?", "SYN, SYN-ACK, ACK: both sides agree on starting sequence numbers."],
      ["Why can UDP be faster than TCP?", "No handshake, no retransmission and no congestion control, so less waiting and overhead."],
      ["What is TCP flow control for?", "It stops a fast sender from overwhelming a slow receiver, using the receive window."],
      ["Name two apps that usually use UDP.", "Video calls and online games: a late packet is worse than a lost one."],
      ["What does a TCP sequence number identify?", "The position of the first byte of the segment in the byte stream."],
    ].map(([front, back]) => ({ deck: "Computer Engineering::Networking", noteType: "basic" as const, fields: { front, back }, tags: ["lecture-7"] })),
  });
  const [oldUdp] = await db.select().from(notes).where(and(eq(notes.userId, userId), eq(notes.firstFieldText, "UDP")));
  await assistant.suggestDeletes(db, {
    userId,
    turnId,
    items: [{ kind: "note", target: oldUdp.id, reason: "The new cards cover UDP in more detail." }],
  });
  await assistant.appendMessage(db, {
    userId,
    chatId: chat.id,
    turnId,
    role: "assistant",
    content: [
      {
        type: "text",
        text: "I made 5 cards from the lecture in Computer Engineering::Networking, tagged lecture-7: the handshake, flow control, sequence numbers, and when UDP beats TCP.\n\nYour old UDP card overlaps with the new ones, so I suggested deleting it. It stays until you approve.",
      },
    ],
  });
  await assistant.finishTurn(db, { userId, turnId, status: "done" });

  return { vocabDeckId: vocab.id };
}

/** @supabase/ssr's cookie: "base64-" + base64url(session JSON), split into chunks if long. */
function sessionCookies(session: unknown) {
  const host = new URL(SUPABASE_URL).hostname.split(".")[0];
  const name = `sb-${host}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const CHUNK = 3180;
  const parts = value.length <= CHUNK ? [value] : (value.match(new RegExp(`.{1,${CHUNK}}`, "g")) ?? []);
  return parts.map((part, i) => ({
    name: parts.length === 1 ? name : `${name}.${i}`,
    value: part,
    domain: "localhost",
    path: "/",
  }));
}

/** Every file under a folder, so the build can be checked for production hosts. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

async function main() {
  console.log("Migrating the local database…");
  run("npx drizzle-kit migrate");

  // ── Demo account ────────────────────────────────────────────────────────
  const { users } = await auth("/auth/v1/admin/users?per_page=1000", { key: SECRET });
  for (const user of users.filter((u: { email: string }) => u.email === EMAIL)) {
    await auth(`/auth/v1/admin/users/${user.id}`, { method: "DELETE", key: SECRET });
  }
  const password = randomBytes(18).toString("base64url");
  const authUser = await auth("/auth/v1/admin/users", {
    method: "POST",
    key: SECRET,
    body: { email: EMAIL, password, email_confirm: true },
  });
  const session = await auth("/auth/v1/token?grant_type=password", { method: "POST", body: { email: EMAIL, password } });

  console.log("Seeding made-up decks, cards and a chat…");
  const { vocabDeckId } = await seed(authUser.id);

  console.log("Building for the local stack…");
  run("npx next build");
  // A hosted project's address (supabase-js itself mentions "*.supabase.co", so match a real one).
  const chunks = filesUnder(path.join(root, ".next", "static")).map((f) => readFileSync(f, "utf8"));
  if (chunks.some((c) => /https:\/\/[a-z0-9]{20}\.supabase\.co/.test(c))) fail("The build points at a hosted Supabase. Refusing.");
  if (!chunks.some((c) => c.includes(SUPABASE_URL))) fail("The build does not use the local Supabase URL. Refusing.");

  const server: ChildProcess = spawn("npx", ["next", "start", "-p", String(PORT)], { cwd: root, env, shell: true, stdio: "ignore" });
  const stopServer = () => {
    if (server.pid) {
      try {
        execSync(process.platform === "win32" ? `taskkill /PID ${server.pid} /T /F` : `kill -- -${server.pid}`, { stdio: "ignore" });
      } catch {
        // already gone
      }
    }
  };
  try {
    for (let i = 0; ; i++) {
      if (await fetch(`${APP}/sign-in`).then((r) => r.ok, () => false)) break;
      if (i > 60) fail("The app did not start on port 3100.");
      await new Promise((r) => setTimeout(r, 1000));
    }

    mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch();
    const shoot = async (name: string, options: BrowserContextOptions, lang: "en" | "th", route: string, ready: (page: Page) => Promise<void>) => {
      const context = await browser.newContext({ colorScheme: "light", ...options });
      await context.addCookies([...sessionCookies(session), { name: "kj-lang", value: lang, domain: "localhost", path: "/" }]);
      const page = await context.newPage();
      await page.goto(`${APP}${route}`);
      if (new URL(page.url()).pathname === "/sign-in") fail(`${name}: the demo session was not accepted.`);
      await ready(page);
      await page.waitForTimeout(600); // let transitions settle
      await page.screenshot({ path: path.join(OUT, `${name}.png`) });
      console.log(`✓ docs/screenshots/${name}.png`);
      await context.close();
    };
    const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
    const text = (value: string) => (page: Page) => page.getByText(value).first().waitFor();

    await shoot("assistant", desktop, "en", "/assistant", text("Lecture 7"));
    await shoot("home", desktop, "en", "/decks", text("IELTS Vocabulary"));
    await shoot("study", desktop, "en", `/decks/${vocabDeckId}/study`, async (page) => {
      await page.getByRole("button", { name: "Show answer" }).click();
      await page.getByText(/[\u0E00-\u0E7F]/).first().waitFor(); // the Thai meaning
    });
    await shoot("browse", desktop, "en", "/browse", text("Merge sort"));
    const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
    await shoot("mobile-th", phone, "th", "/decks", text("IELTS Vocabulary"));

    await browser.close();
  } finally {
    stopServer();
  }
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exit(1);
});
