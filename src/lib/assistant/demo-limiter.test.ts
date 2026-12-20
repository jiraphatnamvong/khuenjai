import { beforeEach, describe, expect, it } from "vitest";
import { demoRequests } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import type { Db } from "@/db";
import { DEMO_REQUEST_TTL_MS, MAX_STEPS } from "./config";
import {
  clientAddress,
  memoryLimiterStore,
  postgresLimiterStore,
  visitorHash,
  type LimiterStore,
} from "./demo-limiter";

const now = new Date("2026-12-20T05:00:00Z");
const day = "2026-12-20";
const limits = { visitorLimit: 3, dailyLimit: 5 };
const budget = { requests: 5, inputTokens: 1000, outputTokens: 1000 };

let db: Db;

beforeEach(async () => {
  ({ db } = await createTestDb());
});

const stores: [string, () => LimiterStore][] = [
  ["postgres", () => postgresLimiterStore(db)],
  ["memory", () => memoryLimiterStore()],
];

describe.each(stores)("%s limiter store", (_name, make) => {
  it("allows each visitor their requests per day, then refuses", async () => {
    const store = make();
    for (let i = 1; i <= 3; i++) {
      expect(await store.claimRequest({ visitor: "a", day, now, ...limits })).toMatchObject({ ok: true, used: i });
    }
    expect(await store.claimRequest({ visitor: "a", day, now, ...limits })).toEqual({
      ok: false,
      code: "visitor_limit",
      used: 3,
      limit: 3,
    });
    // Another visitor, and the same visitor the next day, are counted on their own.
    expect(await store.claimRequest({ visitor: "b", day, now, ...limits })).toMatchObject({ ok: true, used: 1 });
    expect(await store.claimRequest({ visitor: "a", day: "2026-12-21", now, ...limits })).toMatchObject({ ok: true });
  });

  /** Opens a request and makes its first step, so it counts toward the day's total. */
  async function start(store: LimiterStore, visitor: string) {
    const claim = await store.claimRequest({ visitor, day, now, ...limits });
    if (!claim.ok) return claim;
    return { ...claim, step: await store.claimCall({ requestId: claim.requestId, kind: "step", maxSteps: MAX_STEPS, budget, now }) };
  }

  it("stops everyone at the daily total of started requests", async () => {
    const store = make();
    for (const visitor of ["a", "a", "b", "b", "c"]) {
      expect(await start(store, visitor)).toMatchObject({ ok: true, step: { ok: true } });
    }
    expect(await store.claimRequest({ visitor: "d", day, now, ...limits })).toEqual({
      ok: false,
      code: "daily_limit",
      used: 5,
      limit: 5,
    });
  });

  it("doesn't count requests that were opened but never used toward the daily total", async () => {
    const store = make();
    // Five visitors open three requests each and never call the model.
    for (const visitor of ["a", "b", "c", "d", "e"]) {
      for (let i = 0; i < 3; i++) expect((await store.claimRequest({ visitor, day, now, ...limits })).ok).toBe(true);
    }
    expect(await start(store, "real")).toMatchObject({ ok: true, step: { ok: true } });
  });

  it("refuses a first step past the daily total, even for a request opened earlier", async () => {
    const store = make();
    const early = await store.claimRequest({ visitor: "early", day, now, ...limits });
    if (!early.ok) throw new Error("claim failed");
    for (const visitor of ["a", "a", "b", "b", "c"]) await start(store, visitor);
    expect(await store.claimCall({ requestId: early.requestId, kind: "step", maxSteps: MAX_STEPS, budget, now })).toEqual({
      ok: false,
      code: "daily_limit",
    });
  });

  it("refuses steps once the day's token budget is spent", async () => {
    const store = make();
    const first = await start(store, "a");
    if (!first.ok) throw new Error("claim failed");
    await store.recordUsage({ requestId: first.requestId, inputTokens: 600, outputTokens: 100 });
    // Under budget: the same request may go on.
    expect(await store.claimCall({ requestId: first.requestId, kind: "step", maxSteps: MAX_STEPS, budget, now })).toEqual({ ok: true });
    await store.recordUsage({ requestId: first.requestId, inputTokens: 500, outputTokens: 10 });
    // 1,100 input tokens > 1,000: nobody's next step runs today, but tomorrow's do.
    expect(await store.claimCall({ requestId: first.requestId, kind: "step", maxSteps: MAX_STEPS, budget, now })).toEqual({
      ok: false,
      code: "daily_limit",
    });
    const tomorrow = await store.claimRequest({ visitor: "a", day: "2026-12-21", now, ...limits });
    if (!tomorrow.ok) throw new Error("claim failed");
    expect(await store.claimCall({ requestId: tomorrow.requestId, kind: "step", maxSteps: MAX_STEPS, budget, now })).toEqual({ ok: true });
  });

  it("never passes a visitor's cap under concurrent claims", async () => {
    const store = make();
    const same = await Promise.all(Array.from({ length: 8 }, () => store.claimRequest({ visitor: "solo", day, now, ...limits })));
    expect(same.filter((c) => c.ok)).toHaveLength(3);
  });

  it("never passes the daily total under concurrent first steps", async () => {
    const store = make();
    const opened = [];
    for (const visitor of ["a", "b", "c", "d"]) {
      for (let i = 0; i < 3; i++) {
        const claim = await store.claimRequest({ visitor, day, now, ...limits });
        if (claim.ok) opened.push(claim.requestId);
      }
    }
    const steps = await Promise.all(
      opened.map((requestId) => store.claimCall({ requestId, kind: "step", maxSteps: MAX_STEPS, budget, now }))
    );
    expect(steps.filter((c) => c.ok)).toHaveLength(5);
  });

  it("allows MAX_STEPS steps and one title per request, even when replayed concurrently", async () => {
    const store = make();
    const claim = await store.claimRequest({ visitor: "a", day, now, ...limits });
    if (!claim.ok) throw new Error("claim failed");
    const { requestId } = claim;
    const call = (kind: "step" | "title") => store.claimCall({ requestId, kind, maxSteps: MAX_STEPS, budget, now });
    const steps = await Promise.all(Array.from({ length: MAX_STEPS + 5 }, () => call("step")));
    expect(steps.filter((c) => c.ok)).toHaveLength(MAX_STEPS);
    expect(await call("step")).toEqual({ ok: false, code: "spent" });
    const titles = await Promise.all([1, 2, 3].map(() => call("title")));
    expect(titles.filter((c) => c.ok)).toHaveLength(1);
  });

  it("refuses unknown and expired requests", async () => {
    const store = make();
    expect(
      await store.claimCall({ requestId: "00000000-0000-4000-8000-00000000abcd", kind: "step", maxSteps: MAX_STEPS, budget, now })
    ).toEqual({ ok: false, code: "spent" });
    const claim = await store.claimRequest({ visitor: "a", day, now, ...limits });
    if (!claim.ok) throw new Error("claim failed");
    const later = new Date(now.getTime() + DEMO_REQUEST_TTL_MS + 1000);
    expect(await store.claimCall({ requestId: claim.requestId, kind: "step", maxSteps: MAX_STEPS, budget, now: later })).toEqual({
      ok: false,
      code: "spent",
    });
  });
});

describe("postgres limiter store", () => {
  it("deletes rows older than two days as new requests come in", async () => {
    const store = postgresLimiterStore(db);
    const old = new Date("2026-12-15T05:00:00Z");
    await store.claimRequest({ visitor: "a", day: "2026-12-15", now: old, ...limits });
    await store.claimRequest({ visitor: "a", day: "2026-12-18", now: new Date("2026-12-18T05:00:00Z"), ...limits });
    await store.claimRequest({ visitor: "a", day, now, ...limits });
    const days = (await db.select({ day: demoRequests.day }).from(demoRequests)).map((r) => r.day).sort();
    expect(days).toEqual(["2026-12-18", day]);
  });

  it("stores only the visitor's hash", async () => {
    const hash = visitorHash("203.0.113.9", "secret");
    await postgresLimiterStore(db).claimRequest({ visitor: hash, day, now, ...limits });
    const [row] = await db.select().from(demoRequests);
    expect(row.visitorHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain("203.0.113.9");
  });
});

describe("visitor identity", () => {
  const headers = (h: Record<string, string>) => new Headers(h);

  it("uses the first x-forwarded-for hop, then x-real-ip", () => {
    expect(clientAddress(headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientAddress(headers({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
    expect(clientAddress(headers({}))).toBe("unknown");
    expect(clientAddress(headers({ "x-forwarded-for": "::ffff:203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("groups IPv6 addresses by their /64", () => {
    const a = clientAddress(headers({ "x-forwarded-for": "2001:db8:abcd:12:1111:2222:3333:4444" }));
    const b = clientAddress(headers({ "x-forwarded-for": "2001:0db8:abcd:0012::9" }));
    expect(a).toBe("2001:db8:abcd:12::/64");
    expect(b).toBe(a);
    expect(clientAddress(headers({ "x-forwarded-for": "::1" }))).toBe("0:0:0:0::/64");
  });

  it("hashes with the secret", () => {
    expect(visitorHash("203.0.113.9", "one")).toBe(visitorHash("203.0.113.9", "one"));
    expect(visitorHash("203.0.113.9", "one")).not.toBe(visitorHash("203.0.113.9", "two"));
  });
});
