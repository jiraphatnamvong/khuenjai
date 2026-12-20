import { describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import { getDeckTree } from "@/lib/data/decks";
import { SAMPLE_NOTES } from "./sample-data";
import { seedDemo } from "./seed";
import { demoUser } from "./user";

describe("seedDemo", () => {
  it("adds every sample Note with a history that leaves Cards Due and New today", async () => {
    const { db } = await createTestDb();
    const now = new Date("2026-12-20T09:00:00Z");
    const started = performance.now();
    const user = await seedDemo(db, { timeZone: "Asia/Bangkok", uiLanguage: "en", now });
    const seconds = (performance.now() - started) / 1000;

    expect(user.id).toBe(demoUser().id);
    const tree = await getDeckTree(db, { userId: user.id, timeZone: user.timeZone, now });
    expect(tree.map((n) => n.fullName).sort()).toEqual(["Chinese", "Computer Engineering", "English", "Japanese"]);
    const total = (key: "new" | "due" | "learning") => tree.reduce((n, d) => n + d.deck.counts[key], 0);
    expect(total("new")).toBeGreaterThan(0);
    expect(total("due") + total("learning")).toBeGreaterThan(0);
    const notes = await db.query.notes.findMany();
    expect(notes).toHaveLength(SAMPLE_NOTES.length);
    console.log(`seeded in ${seconds.toFixed(2)}s: new ${total("new")}, due ${total("due")}, learning ${total("learning")}`);
  }, 60_000);

  it("is the same history on every visit", async () => {
    const now = new Date("2026-12-20T09:00:00Z");
    const counts = async () => {
      const { db } = await createTestDb();
      await seedDemo(db, { timeZone: "Asia/Bangkok", uiLanguage: "en", now });
      return (await db.query.reviewLogs.findMany()).length;
    };
    expect(await counts()).toBe(await counts());
  }, 60_000);
});
