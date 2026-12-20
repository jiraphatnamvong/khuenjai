/**
 * Limits for the public demo's Assistant proxy (POST /api/demo/assistant):
 * requests per visitor per day, started requests and tokens per day in total
 * (the owner's spend cap), and per request at most MAX_STEPS model steps plus
 * one title. Two
 * stores: Postgres in production (the demo_requests table), and memory
 * everywhere else so local development never touches the live database.
 * Server only.
 */
import { createHmac } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { demoRequests } from "@/db/schema";
import { usageDay } from "@/lib/core";
import { DEMO_REQUEST_TTL_MS } from "./config";

export type RequestClaim =
  | { ok: true; requestId: string; used: number }
  | { ok: false; code: "visitor_limit" | "daily_limit"; used: number; limit: number };

/** Why a model call was refused: the request is used up or unknown, or the day's demo budget is spent. */
export type CallClaim = { ok: true } | { ok: false; code: "spent" | "daily_limit" };

/** What the whole demo may use in one day: started requests, and tokens (see recordUsage). */
export type DailyBudget = { requests: number; inputTokens: number; outputTokens: number };

export interface LimiterStore {
  /**
   * Opens one demo request for a visitor, or refuses it: per visitor every
   * request counts; the day's total counts only requests that made a model
   * call, so opening requests without using them can't block everyone else.
   */
  claimRequest(input: { visitor: string; day: string; visitorLimit: number; dailyLimit: number; now: Date }): Promise<RequestClaim>;
  /**
   * Counts one model call for a request. A step is refused when the request
   * is unknown, expired or used up, when it would start a request past the
   * day's total, or when the day's token budget is spent.
   */
  claimCall(input: { requestId: string; kind: "step" | "title"; maxSteps: number; budget: DailyBudget; now: Date }): Promise<CallClaim>;
  /** Adds a finished step's tokens to its request (input already weighted: see the route). */
  recordUsage(input: { requestId: string; inputTokens: number; outputTokens: number }): Promise<void>;
}

const SPENT = { ok: false, code: "spent" } as const;
const DAILY = { ok: false, code: "daily_limit" } as const;

/** Rows from days before this one can go (today and the two days before stay). */
const oldestKeptDay = (now: Date) => usageDay(new Date(now.getTime() - 2 * 86_400_000)).key;

/** A day's started requests and tokens so far, against the budget. */
function overBudget(day: { started: number; input: number; output: number }, starting: boolean, budget: DailyBudget) {
  return (starting && day.started >= budget.requests) || day.input >= budget.inputTokens || day.output >= budget.outputTokens;
}

/**
 * A lock per day makes count-then-change atomic: two visitors claiming the
 * last request at once queue on the lock, and the second sees the first's row.
 * Transaction-scoped, so it works through Supabase's transaction pooler.
 * Token totals are checked before a step and recorded after it, so a few
 * steps running at once can pass the budget by their own size at most.
 */
export function postgresLimiterStore(db: Db): LimiterStore {
  const lockDay = (tx: Pick<Db, "execute">, day: string) =>
    tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`demo_requests:${day}`}))`);
  return {
    async claimRequest({ visitor, day, visitorLimit, dailyLimit, now }) {
      return db.transaction(async (tx) => {
        await lockDay(tx, day);
        const [row] = await tx
          .select({
            started: sql<number>`count(*) filter (where ${demoRequests.steps} > 0)`.mapWith(Number),
            mine: sql<number>`count(*) filter (where ${demoRequests.visitorHash} = ${visitor})`.mapWith(Number),
          })
          .from(demoRequests)
          .where(eq(demoRequests.day, day));
        if (row.mine >= visitorLimit) return { ok: false, code: "visitor_limit", used: row.mine, limit: visitorLimit } as const;
        if (row.started >= dailyLimit) return { ok: false, code: "daily_limit", used: row.started, limit: dailyLimit } as const;
        const [created] = await tx
          .insert(demoRequests)
          .values({ visitorHash: visitor, day, createdAt: now })
          .returning({ id: demoRequests.id });
        await tx.delete(demoRequests).where(lt(demoRequests.day, oldestKeptDay(now)));
        return { ok: true, requestId: created.id, used: row.mine + 1 } as const;
      });
    },

    async claimCall({ requestId, kind, maxSteps, budget, now }) {
      const fresh = and(eq(demoRequests.id, requestId), gt(demoRequests.createdAt, new Date(now.getTime() - DEMO_REQUEST_TTL_MS)));
      if (kind === "title") {
        // A title is one short Haiku call; one per request.
        const rows = await db
          .update(demoRequests)
          .set({ titled: true })
          .where(and(fresh, eq(demoRequests.titled, false)))
          .returning({ id: demoRequests.id });
        return rows.length === 1 ? { ok: true } : SPENT;
      }
      return db.transaction(async (tx) => {
        const [request] = await tx
          .select({ day: demoRequests.day, steps: demoRequests.steps })
          .from(demoRequests)
          .where(and(fresh, lt(demoRequests.steps, maxSteps)))
          .for("update");
        if (!request) return SPENT;
        await lockDay(tx, request.day);
        const [today] = await tx
          .select({
            started: sql<number>`count(*) filter (where ${demoRequests.steps} > 0)`.mapWith(Number),
            input: sql<number>`coalesce(sum(${demoRequests.inputTokens}), 0)`.mapWith(Number),
            output: sql<number>`coalesce(sum(${demoRequests.outputTokens}), 0)`.mapWith(Number),
          })
          .from(demoRequests)
          .where(eq(demoRequests.day, request.day));
        if (overBudget(today, request.steps === 0, budget)) return DAILY;
        await tx
          .update(demoRequests)
          .set({ steps: sql`${demoRequests.steps} + 1` })
          .where(eq(demoRequests.id, requestId));
        return { ok: true } as const;
      });
    },

    async recordUsage({ requestId, inputTokens, outputTokens }) {
      await db
        .update(demoRequests)
        .set({
          inputTokens: sql`${demoRequests.inputTokens} + ${inputTokens}`,
          outputTokens: sql`${demoRequests.outputTokens} + ${outputTokens}`,
        })
        .where(eq(demoRequests.id, requestId));
    },
  };
}

type MemoryRequest = {
  visitor: string;
  day: string;
  steps: number;
  titled: boolean;
  inputTokens: number;
  outputTokens: number;
  createdAt: number;
};

/** The same limits in memory (one process; JavaScript runs each claim to the end before the next). */
export function memoryLimiterStore(): LimiterStore {
  const requests = new Map<string, MemoryRequest>();
  const totals = (day: string) => {
    let started = 0;
    let input = 0;
    let output = 0;
    for (const r of requests.values()) {
      if (r.day !== day) continue;
      if (r.steps > 0) started++;
      input += r.inputTokens;
      output += r.outputTokens;
    }
    return { started, input, output };
  };
  return {
    async claimRequest({ visitor, day, visitorLimit, dailyLimit, now }) {
      const oldest = oldestKeptDay(now);
      let mine = 0;
      for (const [id, r] of requests) {
        if (r.day < oldest) requests.delete(id);
        else if (r.day === day && r.visitor === visitor) mine++;
      }
      const { started } = totals(day);
      if (mine >= visitorLimit) return { ok: false, code: "visitor_limit", used: mine, limit: visitorLimit };
      if (started >= dailyLimit) return { ok: false, code: "daily_limit", used: started, limit: dailyLimit };
      const requestId = crypto.randomUUID();
      requests.set(requestId, { visitor, day, steps: 0, titled: false, inputTokens: 0, outputTokens: 0, createdAt: now.getTime() });
      return { ok: true, requestId, used: mine + 1 };
    },

    async claimCall({ requestId, kind, maxSteps, budget, now }) {
      const r = requests.get(requestId);
      if (!r || r.createdAt <= now.getTime() - DEMO_REQUEST_TTL_MS) return SPENT;
      if (kind === "title") {
        if (r.titled) return SPENT;
        r.titled = true;
        return { ok: true };
      }
      if (r.steps >= maxSteps) return SPENT;
      if (overBudget(totals(r.day), r.steps === 0, budget)) return DAILY;
      r.steps++;
      return { ok: true };
    },

    async recordUsage({ requestId, inputTokens, outputTokens }) {
      const r = requests.get(requestId);
      if (!r) return;
      r.inputTokens += inputTokens;
      r.outputTokens += outputTokens;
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
