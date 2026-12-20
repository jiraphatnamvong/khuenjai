/**
 * Limits for the public demo's Assistant proxy (POST /api/demo/assistant):
 * requests per visitor per day, requests per day in total (the owner's spend
 * cap), and per request at most MAX_STEPS model steps plus one title. Two
 * stores: Postgres in production (the demo_requests table), and memory
 * everywhere else so local development never touches the live database.
 * Server only.
 */
import { createHmac } from "node:crypto";
import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { demoRequests } from "@/db/schema";
import { usageDay } from "@/lib/core";
import { DEMO_REQUEST_TTL_MS } from "./config";

export type RequestClaim =
  | { ok: true; requestId: string; used: number }
  | { ok: false; code: "visitor_limit" | "daily_limit"; used: number; limit: number };

export interface LimiterStore {
  /** Counts one new demo request, or refuses it; atomic, so concurrent claims never pass a cap. */
  claimRequest(input: { visitor: string; day: string; visitorLimit: number; dailyLimit: number; now: Date }): Promise<RequestClaim>;
  /** Counts one model call for a request; false when the request is unknown, expired, or has used its calls. */
  claimCall(input: { requestId: string; kind: "step" | "title"; maxSteps: number; now: Date }): Promise<boolean>;
}

/** Rows from days before this one can go (today and the two days before stay). */
const oldestKeptDay = (now: Date) => usageDay(new Date(now.getTime() - 2 * 86_400_000)).key;

/**
 * A lock per day makes count-then-insert atomic: two visitors claiming the
 * last request at once queue on the lock, and the second sees the first's row.
 * Transaction-scoped, so it works through Supabase's transaction pooler.
 */
export function postgresLimiterStore(db: Db): LimiterStore {
  return {
    async claimRequest({ visitor, day, visitorLimit, dailyLimit, now }) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`demo_requests:${day}`}))`);
        const [row] = await tx
          .select({
            total: count(),
            mine: sql<number>`count(*) filter (where ${demoRequests.visitorHash} = ${visitor})`.mapWith(Number),
          })
          .from(demoRequests)
          .where(eq(demoRequests.day, day));
        if (row.mine >= visitorLimit) return { ok: false, code: "visitor_limit", used: row.mine, limit: visitorLimit } as const;
        if (row.total >= dailyLimit) return { ok: false, code: "daily_limit", used: row.total, limit: dailyLimit } as const;
        const [created] = await tx
          .insert(demoRequests)
          .values({ visitorHash: visitor, day, createdAt: now })
          .returning({ id: demoRequests.id });
        await tx.delete(demoRequests).where(lt(demoRequests.day, oldestKeptDay(now)));
        return { ok: true, requestId: created.id, used: row.mine + 1 } as const;
      });
    },

    async claimCall({ requestId, kind, maxSteps, now }) {
      const fresh = and(eq(demoRequests.id, requestId), gt(demoRequests.createdAt, new Date(now.getTime() - DEMO_REQUEST_TTL_MS)));
      // One statement each: the check and the count can't be split by a concurrent call.
      const rows =
        kind === "step"
          ? await db
              .update(demoRequests)
              .set({ steps: sql`${demoRequests.steps} + 1` })
              .where(and(fresh, lt(demoRequests.steps, maxSteps)))
              .returning({ id: demoRequests.id })
          : await db
              .update(demoRequests)
              .set({ titled: true })
              .where(and(fresh, eq(demoRequests.titled, false)))
              .returning({ id: demoRequests.id });
      return rows.length === 1;
    },
  };
}

/** The same limits in memory (one process; JavaScript runs each claim to the end before the next). */
export function memoryLimiterStore(): LimiterStore {
  const requests = new Map<string, { visitor: string; day: string; steps: number; titled: boolean; createdAt: number }>();
  return {
    async claimRequest({ visitor, day, visitorLimit, dailyLimit, now }) {
      const oldest = oldestKeptDay(now);
      let total = 0;
      let mine = 0;
      for (const [id, r] of requests) {
        if (r.day < oldest) requests.delete(id);
        else if (r.day === day) {
          total++;
          if (r.visitor === visitor) mine++;
        }
      }
      if (mine >= visitorLimit) return { ok: false, code: "visitor_limit", used: mine, limit: visitorLimit };
      if (total >= dailyLimit) return { ok: false, code: "daily_limit", used: total, limit: dailyLimit };
      const requestId = crypto.randomUUID();
      requests.set(requestId, { visitor, day, steps: 0, titled: false, createdAt: now.getTime() });
      return { ok: true, requestId, used: mine + 1 };
    },

    async claimCall({ requestId, kind, maxSteps, now }) {
      const r = requests.get(requestId);
      if (!r || r.createdAt <= now.getTime() - DEMO_REQUEST_TTL_MS) return false;
      if (kind === "step") {
        if (r.steps >= maxSteps) return false;
        r.steps++;
      } else {
        if (r.titled) return false;
        r.titled = true;
      }
      return true;
    },
  };
}

/**
 * The visitor's IP as the proxy sees it: on Vercel the first x-forwarded-for
 * hop is the client (Vercel sets the header itself). IPv6 is cut to its /64,
 * since one home connection gets a whole /64 and could rotate through it.
 */
export function clientAddress(headers: Headers): string {
  const raw = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "";
  if (!raw) return "unknown";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(raw);
  if (mapped) return mapped[1];
  if (!raw.includes(":")) return raw;
  return ipv6Prefix64(raw) ?? raw.toLowerCase();
}

/** The first four groups of an IPv6 address, with "::" expanded; null if it isn't one. */
function ipv6Prefix64(address: string): string | null {
  const ip = address.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const groups = [...head, ...Array<string>(missing).fill("0"), ...tail];
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** The secret visitor hashes are keyed with: DEMO_VISITOR_SECRET, else one derived from SUPABASE_SECRET_KEY. */
export function visitorSecret(): string | null {
  const own = process.env.DEMO_VISITOR_SECRET?.trim();
  if (own) return own;
  const base = process.env.SUPABASE_SECRET_KEY?.trim();
  return base ? createHmac("sha256", base).update("khuenjai/demo-visitor/v1").digest("hex") : null;
}

/** Who the visitor is, as stored: an HMAC of their address, never the address itself. */
export function visitorHash(address: string, secret: string): string {
  return createHmac("sha256", secret).update(address).digest("hex");
}
