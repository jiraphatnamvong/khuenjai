import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import type { Db } from "@/db";

const getDb = vi.hoisted(() => vi.fn<() => Db>());
vi.mock("@/db", () => ({ getDb }));

import { GET } from "./route";

const call = (authorization?: string) =>
  GET(new Request("http://localhost/api/keep-alive", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  getDb.mockReset();
  vi.stubEnv("CRON_SECRET", "test-secret");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/keep-alive", () => {
  it("queries the database for Vercel Cron", async () => {
    const { db, client } = await createTestDb();
    getDb.mockReturnValue(db);
    const query = vi.spyOn(client, "query");
    const response = await call("Bearer test-secret");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it.each([undefined, "Bearer wrong", "test-secret", "Bearer "])("refuses %s without a query", async (authorization) => {
    expect((await call(authorization)).status).toBe(401);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("refuses everyone when CRON_SECRET is not set", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call("Bearer undefined")).status).toBe(503);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("fails loudly when the database is down", async () => {
    getDb.mockReturnValue({ $count: () => Promise.reject(new Error("down")) } as unknown as Db);
    await expect(call("Bearer test-secret")).rejects.toThrow("down");
  });

  it("is what vercel.json schedules, each entry once a day (the Hobby plan's limit)", () => {
    const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
    expect(crons.length).toBeGreaterThan(0);
    for (const cron of crons) {
      expect(cron.path).toBe("/api/keep-alive");
      expect(cron.schedule).toMatch(/^\d+ \d+ \* \* \*$/);
    }
  });
});
