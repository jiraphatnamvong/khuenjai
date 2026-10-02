import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { cards, media, notes, reviewLogs, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import type { MediaStore } from "@/lib/media/storage";
import { browseNotes } from "./browse";
import { createDeckPath, getDeckTree } from "./decks";
import { createNote } from "./notes";
import { ShareLinkError, copySharedDeck, getShareToken, getSharedDeck, shareDeck, stopSharingDeck } from "./share";

const ploy = "00000000-0000-4000-8000-000000000001";
const mint = "00000000-0000-4000-8000-000000000002";
const now = new Date("2026-10-02T03:00:00Z");
const picture = "3f2a9c0b1d2e3f405162.jpg";

let db: Db;
let copies: [string, string][];
const store: MediaStore = {
  put: async () => {},
  signedUrl: async (p) => p,
  copy: async (from, to) => {
    copies.push([from, to]);
  },
};

beforeEach(async () => {
  ({ db } = await createTestDb());
  copies = [];
  await db.insert(users).values([
    { id: ploy, email: "ploy@example.com", name: "Ploy" },
    { id: mint, email: "mint@example.com" },
  ]);
});

async function ployDeck() {
  const english = await createDeckPath(db, ploy, "Languages::English");
  const b2 = await createDeckPath(db, ploy, "Languages::English::B2");
  await createNote(db, {
    userId: ploy,
    deckId: english.id,
    noteType: "vocabulary",
    fields: { word: "fabulous", meaning_th: "ยอดเยี่ยม", image: `<img src="${picture}">` },
    tags: ["adj", "leech"],
    now,
  });
  await createNote(db, {
    userId: ploy,
    deckId: b2.id,
    noteType: "basic",
    fields: { front: "postpone", back: "เลื่อน" },
    now,
  });
  await db.insert(media).values({
    userId: ploy,
    sha256: "3f2a9c0b1d2e3f4051627384",
    fileName: picture,
    mimeType: "image/jpeg",
    size: 10,
    storagePath: `${ploy}/${picture}`,
  });
  return english;
}

describe("Share Links", () => {
  it("turns a Deck's link on, off, and on again with the same token, only for its owner", async () => {
    const english = await ployDeck();
    const token = await shareDeck(db, { userId: ploy, deckId: english.id });
    expect(await getShareToken(db, { userId: ploy, deckId: english.id })).toBe(token);
    expect(await getSharedDeck(db, token)).toMatchObject({
      deckName: "English",
      ownerName: "Ploy",
      noteCount: 2,
      subdeckCount: 1,
    });

    await stopSharingDeck(db, { userId: ploy, deckId: english.id });
    expect(await getShareToken(db, { userId: ploy, deckId: english.id })).toBeNull();
    await expect(getSharedDeck(db, token)).rejects.toThrow(ShareLinkError);

    expect(await shareDeck(db, { userId: ploy, deckId: english.id })).toBe(token);
    await expect(shareDeck(db, { userId: mint, deckId: english.id })).rejects.toThrow("Deck not found.");
    await expect(getSharedDeck(db, "not a token")).rejects.toThrow(ShareLinkError);
  });

  it("copies the Deck and its Subdecks with Notes, Tags and pictures, but no study history", async () => {
    const english = await ployDeck();
    const [ployCard] = await db.select().from(cards).limit(1);
    await db.update(cards).set({ state: 2, reps: 5 }).where(eq(cards.id, ployCard.id));
    const token = await shareDeck(db, { userId: ploy, deckId: english.id });

    const result = await copySharedDeck(db, store, { token, userId: mint, now });
    expect(result).toMatchObject({ fullName: "English", noteCount: 2 });

    const tree = await getDeckTree(db, { userId: mint, timeZone: "Asia/Bangkok", now });
    expect(tree.map((n) => [n.fullName, n.children.map((c) => c.fullName)])).toEqual([["English", ["English::B2"]]]);
    const { rows } = await browseNotes(db, { userId: mint, query: "", timeZone: "Asia/Bangkok", now, sort: "word" });
    expect(rows.map((r) => [r.word, r.deckName, r.tags, r.status.kind])).toEqual([
      ["fabulous", "English", ["adj"], "new"],
      ["postpone", "English::B2", [], "new"],
    ]);
    expect(copies).toEqual([[`${ploy}/${picture}`, `${mint}/${picture}`]]);
    expect(await db.select().from(media).where(eq(media.userId, mint))).toHaveLength(1);
    expect(await db.select().from(reviewLogs)).toHaveLength(0);
  });

  it("keeps the owner's order for the new Cards", async () => {
    const deck = await createDeckPath(db, ploy, "Words");
    const words = ["one", "two", "three", "four", "five", "six"];
    for (const [i, w] of words.entries()) {
      await createNote(db, {
        userId: ploy,
        deckId: deck.id,
        noteType: "basic",
        fields: { front: w, back: w },
        now: new Date(now.getTime() + i * 1000),
      });
    }
    const token = await shareDeck(db, { userId: ploy, deckId: deck.id });
    await copySharedDeck(db, store, { token, userId: mint, now });
    const mine = await db
      .select({ front: notes.firstFieldText, due: cards.due })
      .from(cards)
      .innerJoin(notes, eq(notes.id, cards.noteId))
      .where(eq(cards.userId, mint))
      .orderBy(cards.due);
    expect(mine.map((c) => c.front)).toEqual(words);
  });

  it("names a second copy 'English (2)', and refuses copying your own Deck", async () => {
    const english = await ployDeck();
    const token = await shareDeck(db, { userId: ploy, deckId: english.id });
    await copySharedDeck(db, store, { token, userId: mint, now });
    const second = await copySharedDeck(db, store, { token, userId: mint, now });
    expect(second.fullName).toBe("English (2)");
    // The picture is already Mint's: not copied again.
    expect(copies).toHaveLength(1);
    expect(
      await db
        .select()
        .from(notes)
        .where(and(eq(notes.userId, mint)))
    ).toHaveLength(4);
    await expect(copySharedDeck(db, store, { token, userId: ploy, now })).rejects.toThrow(ShareLinkError);
  });
});
