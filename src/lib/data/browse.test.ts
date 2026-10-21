import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { cards, decks, notes, tags, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { browseNotes, browseSidebar, deleteNotes, moveNotesToDeck, setNotesSuspended, tagNotes } from "./browse";
import { createDeckPath, setDeckOptions } from "./decks";
import { createNote } from "./notes";

const timeZone = "Asia/Bangkok";
// 10:00 Bangkok on 1 October 2026
const now = new Date("2026-10-01T03:00:00Z");
const ploy = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const DAY = 24 * 60 * 60 * 1000;

let db: Db;

beforeEach(async () => {
  ({ db } = await createTestDb());
  await db.insert(users).values([
    { id: ploy, email: "ploy@example.com" },
    { id: other, email: "other@example.com" },
  ]);
});

async function vocab(deckId: string, word: string, meaningTh: string, opts: { tags?: string[]; at?: number; userId?: string } = {}) {
  const { note } = await createNote(db, {
    userId: opts.userId ?? ploy,
    deckId,
    noteType: "vocabulary",
    fields: { word: `<b>${word}</b>`, meaning_th: meaningTh },
    tags: opts.tags,
    now: new Date(now.getTime() + (opts.at ?? 0) * 1000),
  });
  return note.id;
}

const search = (query: string, extra: Partial<Parameters<typeof browseNotes>[1]> = {}) =>
  browseNotes(db, { userId: ploy, query, timeZone, now, ...extra });

describe("browseNotes", () => {
  it("lists one row per Note, newest first, with plain-text word and meaning", async () => {
    const english = await createDeckPath(db, ploy, "English");
    await vocab(english.id, "fable", "นิทาน", { at: 1 });
    await vocab(english.id, "fabulous", "มหัศจรรย์", { at: 2, tags: ["adj"] });

    const { total, rows } = await search("");
    expect(total).toBe(2);
    expect(rows.map((r) => r.word)).toEqual(["fabulous", "fable"]);
    expect(rows[0]).toMatchObject({ meaning: "มหัศจรรย์", deckName: "English", tags: ["adj"], status: { kind: "new" } });
  });

  it("searches text in any field, Decks with their Subdecks, Tags with child Tags, and negation", async () => {
    const english = await createDeckPath(db, ploy, "English");
    const b2 = await createDeckPath(db, ploy, "English::B2");
    const japanese = await createDeckPath(db, ploy, "Japanese");
    await vocab(english.id, "cat", "แมว", { tags: ["animal::pet"] });
    await vocab(b2.id, "fabulous", "มหัศจรรย์", { tags: ["adj"] });
    await vocab(japanese.id, "猫", "แมว");
    const foreign = await createDeckPath(db, other, "English");
    await vocab(foreign.id, "cat", "แมว", { userId: other });

    const words = async (q: string) => (await search(q, { sort: "word" })).rows.map((r) => r.word);
    expect(await words("แมว")).toEqual(["cat", "猫"]);
    expect(await words("deck:english")).toEqual(["cat", "fabulous"]);
    expect(await words("deck:English::B2")).toEqual(["fabulous"]);
    expect(await words("tag:animal")).toEqual(["cat"]);
    expect(await words("แมว -deck:Japanese")).toEqual(["cat"]);
    expect(await words("deck:Nope")).toEqual([]);
    expect(await words("<b>")).toEqual([]);
  });

  it("shows Due, Due in n days and Suspended, and filters with is:", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const due = await vocab(deck.id, "due", "ก");
    const later = await vocab(deck.id, "later", "ข");
    const paused = await vocab(deck.id, "paused", "ค");
    await db.update(cards).set({ state: 2, due: new Date(now.getTime() - DAY) }).where(eq(cards.noteId, due));
    await db.update(cards).set({ state: 2, due: new Date(now.getTime() + 12 * DAY) }).where(eq(cards.noteId, later));
    await setNotesSuspended(db, { userId: ploy, noteIds: [paused], suspended: true });

    const byWord = Object.fromEntries((await search("")).rows.map((r) => [r.word, r.status]));
    expect(byWord).toEqual({ due: { kind: "due" }, later: { kind: "later", days: 12 }, paused: { kind: "suspended" } });
    expect((await search("is:due")).rows.map((r) => r.word)).toEqual(["due"]);
    expect((await search("is:suspended")).rows.map((r) => r.word)).toEqual(["paused"]);
    // As in Anki, is:new includes a suspended New Card.
    expect((await search("is:new")).rows.map((r) => r.word)).toEqual(["paused"]);
    expect((await search("", { sort: "due" })).rows.map((r) => r.word)).toEqual(["due", "later", "paused"]);
  });
});

describe("Browse actions", () => {
  it("moves Notes into a Deck by name, creating it, and bumps their versions", async () => {
    const english = await createDeckPath(db, ploy, "English");
    const id = await vocab(english.id, "fabulous", "มหัศจรรย์");
    const result = await moveNotesToDeck(db, { userId: ploy, noteIds: [id], deckName: "English::B2" });
    expect(result).toMatchObject({ moved: 1, deckName: "English::B2" });
    const [note] = await db.select().from(notes).where(eq(notes.id, id));
    expect(note).toMatchObject({ deckId: result.deckId, version: 2 });
 
    // Both Decks changed, so a pending delete Suggestion for either sees it (ADR 0006).
    const versions = Object.fromEntries((await db.select().from(decks)).map((d) => [d.name, d.version]));
    expect(versions).toEqual({ English: 2, B2: 2 });
  });

  it("adds and removes Tags, deleting a Tag no Note has any more, and never touches another User's Notes", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const a = await vocab(deck.id, "a", "ก", { tags: ["old"] });
    const b = await vocab(deck.id, "b", "ข");
    const theirs = await vocab((await createDeckPath(db, other, "X")).id, "c", "ค", { userId: other });

    expect(await tagNotes(db, { userId: ploy, noteIds: [a, b, theirs], add: ["Verb"] })).toEqual({ changed: 2 });
    expect(await tagNotes(db, { userId: ploy, noteIds: [a, b], add: ["verb"] })).toEqual({ changed: 0 });
    expect(await tagNotes(db, { userId: ploy, noteIds: [a], remove: ["OLD"] })).toEqual({ changed: 1 });

    const tagRows = await db.select().from(tags);
    expect(tagRows.map((t) => [t.name, t.version])).toEqual([["Verb", 2]]);
    expect((await search("tag:verb")).total).toBe(2);
    expect((await browseNotes(db, { userId: other, query: "tag:verb", timeZone, now })).total).toBe(0);
  });

  it("suspends, unsuspends and deletes only the User's own Notes", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const a = await vocab(deck.id, "a", "ก");
    const theirs = await vocab((await createDeckPath(db, other, "X")).id, "c", "ค", { userId: other });

    expect(await setNotesSuspended(db, { userId: ploy, noteIds: [a, theirs], suspended: true })).toEqual({ changed: 1 });
    expect(await setNotesSuspended(db, { userId: ploy, noteIds: [a], suspended: false })).toEqual({ changed: 1 });
    expect(await deleteNotes(db, { userId: ploy, noteIds: [a, theirs] })).toEqual({ deleted: 1 });
    expect(await db.select().from(notes)).toHaveLength(1);
  });
});

describe("browseSidebar", () => {
  it("lists Decks in tree order with Note counts that include Subdecks, and Tags with counts", async () => {
    const english = await createDeckPath(db, ploy, "English");
    const b2 = await createDeckPath(db, ploy, "English::B2");
    await createDeckPath(db, ploy, "Japanese");
    await vocab(english.id, "a", "ก", { tags: ["verb"] });
    await vocab(b2.id, "b", "ข", { tags: ["verb"] });

    const { decks, tags: tagList } = await browseSidebar(db, ploy);
    expect(decks.map((d) => [d.fullName, d.depth, d.noteCount, d.hasChildren])).toEqual([
      ["English", 0, 2, true],
      ["English::B2", 1, 1, false],
      ["Japanese", 0, 0, false],
    ]);
    expect(tagList).toMatchObject([{ name: "verb", noteCount: 2 }]);
  });
});

describe("setDeckOptions", () => {
  it("sets a Deck's daily limits within 0 to 9999 and its Production option, only for its owner", async () => {
    const english = await createDeckPath(db, ploy, "English");
    expect((await browseSidebar(db, ploy)).decks[0]).toMatchObject({ newPerDay: 20, reviewsPerDay: 200, production: true });
    const options = { newPerDay: 5, reviewsPerDay: 0, production: false };
    await setDeckOptions(db, { userId: ploy, deckId: english.id, ...options });
    expect((await browseSidebar(db, ploy)).decks[0]).toMatchObject(options);
    await expect(setDeckOptions(db, { userId: ploy, deckId: english.id, ...options, newPerDay: -1 })).rejects.toThrow(
      RangeError
    );
    await expect(setDeckOptions(db, { userId: other, deckId: english.id, ...options })).rejects.toThrow("Deck not found.");
  });

  it("applies a change of Production to the Vocabulary Notes already in the Deck, not its Subdecks", async () => {
    const english = await createDeckPath(db, ploy, "English");
    const tech = await createDeckPath(db, ploy, "English::Tech");
    const add = async (deckId: string, noteType: "vocabulary" | "basic", fields: Record<string, string>) =>
      (await createNote(db, { userId: ploy, deckId, noteType, fields, now })).note;
    const ticked = await add(english.id, "vocabulary", { word: "agenda", meaning_th: "วาระ", add_production: "y" });
    const plain = await add(english.id, "vocabulary", { word: "quorum", meaning_th: "องค์ประชุม" });
    const basic = await add(english.id, "basic", { front: "hi", back: "สวัสดี" });
    const sub = await add(tech.id, "vocabulary", { word: "deploy", meaning_th: "นำขึ้นระบบ", add_production: "y" });
    const ordsOf = async (noteId: string) =>
      (await db.select({ ord: cards.ord }).from(cards).where(eq(cards.noteId, noteId))).map((c) => c.ord).sort();
    const noteOf = async (noteId: string) => (await db.select().from(notes).where(eq(notes.id, noteId)))[0];
    const sidebarOf = async (deckId: string) => (await browseSidebar(db, ploy)).decks.find((d) => d.id === deckId);
    const set = (production: boolean, newPerDay = 20) =>
      setDeckOptions(db, { userId: ploy, deckId: english.id, newPerDay, reviewsPerDay: 200, production, now });

    expect(await sidebarOf(english.id)).toMatchObject({ vocabularyNotes: 2, productionNotes: 1 });

    expect(await set(false)).toEqual({ addedCards: 0, removedCards: 1 });
    expect(await ordsOf(ticked.id)).toEqual([0]);
    expect((await noteOf(ticked.id)).fields.add_production).toBe("");
    expect((await noteOf(ticked.id)).version).toBe(ticked.version + 1);
    expect((await noteOf(plain.id)).version).toBe(plain.version);
    expect(await ordsOf(basic.id)).toEqual([0]);
    expect(await sidebarOf(english.id)).toMatchObject({ production: false, vocabularyNotes: 2, productionNotes: 0 });

    // Saving without a change of Production touches no Note.
    expect(await set(false, 5)).toEqual({ addedCards: 0, removedCards: 0 });
    expect((await noteOf(ticked.id)).version).toBe(ticked.version + 1);

    expect(await set(true)).toEqual({ addedCards: 2, removedCards: 0 });
    expect(await ordsOf(ticked.id)).toEqual([0, 1]);
    expect(await ordsOf(plain.id)).toEqual([0, 1]);
    expect((await noteOf(plain.id)).fields.add_production).toBe("y");
    // The Subdeck has its own Options, so its Notes stay as they were.
    expect(await ordsOf(sub.id)).toEqual([0, 1]);
    expect((await noteOf(sub.id)).version).toBe(sub.version);
  });
});
