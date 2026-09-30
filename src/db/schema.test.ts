import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { Db } from "./index";
import { cards, decks, notes, users } from "./schema";
import { createTestDb } from "./test-db";

let db: Db;
let client: PGlite;
const userId = "00000000-0000-4000-8000-000000000001";

beforeEach(async () => {
  ({ db, client } = await createTestDb());
  await db.insert(users).values({ id: userId, email: "a@example.com" });
});

describe("schema", () => {
  it("turns Row Level Security on for every table", async () => {
    const { rows } = await client.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'`
    );
    expect(rows.length).toBeGreaterThanOrEqual(10);
    expect(rows.filter((r) => !r.relrowsecurity).map((r) => r.relname)).toEqual([]);
  });

  it("refuses two top-level Decks with the same name for one User (NULL parent counts as equal)", async () => {
    await db.insert(decks).values({ userId, name: "Japanese" });
    await expect(db.insert(decks).values({ userId, name: "Japanese" })).rejects.toThrow();
  });

  it("allows the same Subdeck name under different parents", async () => {
    const [jp] = await db.insert(decks).values({ userId, name: "Japanese" }).returning();
    const [zh] = await db.insert(decks).values({ userId, name: "Chinese" }).returning();
    await db.insert(decks).values([
      { userId, parentId: jp.id, name: "Verbs" },
      { userId, parentId: zh.id, name: "Verbs" },
    ]);
    expect(await db.select().from(decks)).toHaveLength(4);
  });

  it("deletes a Note's Cards (its Siblings) with the Note, and a Deck's Notes with the Deck", async () => {
    const [deck] = await db.insert(decks).values({ userId, name: "Japanese" }).returning();
    const [note] = await db
      .insert(notes)
      .values({ userId, deckId: deck.id, noteType: "basic_reversed", fields: { front: "猫", back: "แมว" } })
      .returning();
    await db.insert(cards).values([
      { userId, noteId: note.id, ord: 0 },
      { userId, noteId: note.id, ord: 1 },
    ]);
    await db.delete(decks).where(sql`${decks.id} = ${deck.id}`);
    expect(await db.select().from(notes)).toHaveLength(0);
    expect(await db.select().from(cards)).toHaveLength(0);
  });

  it("gives new Cards the FSRS New state, due now", async () => {
    const [deck] = await db.insert(decks).values({ userId, name: "D" }).returning();
    const [note] = await db
      .insert(notes)
      .values({ userId, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "b" } })
      .returning();
    const [card] = await db.insert(cards).values({ userId, noteId: note.id, ord: 0 }).returning();
    expect(card).toMatchObject({ state: 0, reps: 0, lapses: 0, learningSteps: 0, suspended: false });
  });
});
