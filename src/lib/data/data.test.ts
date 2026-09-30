import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { cards, decks, noteTags, reviewLogs, tags, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { CardState, Rating, createScheduler } from "@/lib/core";
import { createDeckPath, getDeckTree } from "./decks";
import { NotFoundError, createNote } from "./notes";
import { getStudyQueue, recordReview } from "./study";

const timeZone = "Asia/Bangkok";
// 10:00 Bangkok on 1 October 2026
const now = new Date("2026-10-01T03:00:00Z");
const scheduler = createScheduler({ enable_fuzz: false });
const ploy = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

let db: Db;

beforeEach(async () => {
  ({ db } = await createTestDb());
  await db.insert(users).values([
    { id: ploy, email: "ploy@example.com" },
    { id: other, email: "other@example.com" },
  ]);
});

async function addNotes(deckId: string, words: [string, string][], noteType: "basic" | "basic_reversed" = "basic") {
  // One second apart, so new Cards come in the order they were added.
  for (const [i, [front, back]] of words.entries())
    await createNote(db, { userId: ploy, deckId, noteType, fields: { front, back }, now: new Date(now.getTime() - (words.length - i) * 1000) });
}

describe("createDeckPath", () => {
  it("creates missing parents and reuses existing Decks", async () => {
    const verbs = await createDeckPath(db, ploy, "Japanese::N5::Verbs");
    const again = await createDeckPath(db, ploy, " Japanese :: N5 :: Verbs ");
    expect(again.id).toBe(verbs.id);
    await createDeckPath(db, ploy, "Japanese::N4");
    const tree = await getDeckTree(db, { userId: ploy, timeZone, now });
    expect(tree).toHaveLength(1);
    expect(tree[0].children.map((c) => c.fullName)).toEqual(["Japanese::N4", "Japanese::N5"]);
  });
});

describe("createNote", () => {
  it("makes one Card for Basic and two Siblings for Basic (and reversed card), cleaning the HTML", async () => {
    const deck = await createDeckPath(db, ploy, "Japanese");
    const basic = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "basic",
      fields: { front: "<b>猫</b><script>alert(1)</script>", back: "แมว" },
      now,
    });
    expect(basic.cards).toHaveLength(1);
    expect(basic.note.fields.front).toBe("<b>猫</b>");

    const reversed = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "basic_reversed",
      fields: { front: "犬", back: "สุนัข" },
      now,
    });
    expect(reversed.cards.map((c) => c.ord).sort()).toEqual([0, 1]);
    expect(reversed.cards.every((c) => c.state === CardState.New)).toBe(true);
  });

  it("refuses a Deck that belongs to someone else", async () => {
    const deck = await createDeckPath(db, other, "Private");
    await expect(
      createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "b" }, now })
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("getDeckTree counts", () => {
  it("rolls Subdeck Cards up into the parent and applies the Deck's new-Card limit", async () => {
    const n5 = await createDeckPath(db, ploy, "Japanese::N5");
    const n4 = await createDeckPath(db, ploy, "Japanese::N4");
    await addNotes(n5.id, [["水", "น้ำ"], ["本", "หนังสือ"]], "basic_reversed");
    await addNotes(n4.id, [["駅", "สถานี"]]);

    const [japanese] = await getDeckTree(db, { userId: ploy, timeZone, now });
    expect(japanese.deck.counts).toEqual({ new: 5, learning: 0, due: 0 });
    expect(japanese.children.find((c) => c.deck.name === "N5")?.deck.counts.new).toBe(4);

    await db.update(decks).set({ newPerDay: 3 }).where(eq(decks.id, japanese.deck.id));
    const [limited] = await getDeckTree(db, { userId: ploy, timeZone, now });
    expect(limited.deck.counts.new).toBe(3);
  });

  it("never shows another User's Decks", async () => {
    await createDeckPath(db, other, "Secret");
    expect(await getDeckTree(db, { userId: ploy, timeZone, now })).toEqual([]);
  });
});

describe("Study Session", () => {
  it("queues the Deck's Due Cards with question, answer and four previews, keeping Siblings apart", async () => {
    const deck = await createDeckPath(db, ploy, "Japanese");
    await addNotes(deck.id, [["猫", "แมว"], ["犬", "สุนัข"]], "basic_reversed");

    const queue = await getStudyQueue(db, { userId: ploy, timeZone, now, deckId: deck.id, scheduler });
    expect(queue).toHaveLength(4);
    expect(queue[0]).toMatchObject({ question: "猫", answer: "แมว", isLeech: false });
    expect(queue[0].previews.map((p) => p.rating)).toEqual([1, 2, 3, 4]);
    for (let i = 1; i < queue.length; i++) expect(queue[i].noteId).not.toBe(queue[i - 1].noteId);
  });

  it("saves a Review, writes the Review Log, and counts it against today's limit", async () => {
    const deck = await createDeckPath(db, ploy, "Japanese");
    await addNotes(deck.id, [["猫", "แมว"], ["犬", "สุนัข"]]);
    await db.update(decks).set({ newPerDay: 1 }).where(eq(decks.id, deck.id));

    const [first] = await getStudyQueue(db, { userId: ploy, timeZone, now, deckId: deck.id, scheduler });
    const { card } = await recordReview(db, { userId: ploy, now, cardId: first.id, rating: Rating.Good, durationMs: 4200, scheduler });
    expect(card.state).not.toBe(CardState.New);
    expect(card.reps).toBe(1);

    const logs = await db.select().from(reviewLogs);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ rating: 3, state: CardState.New, durationMs: 4200, origin: "app" });

    // The one new Card allowed today is used up. The reviewed Card is now in
    // learning, due in 10 minutes: inside Anki's 20-minute learn-ahead, so it
    // is the only Card left in the queue.
    const later = await getStudyQueue(db, { userId: ploy, timeZone, now, deckId: deck.id, scheduler });
    expect(later.map((c) => [c.id, c.state])).toEqual([[card.id, CardState.Learning]]);
  });

  it("tags the Note 'leech' on the lapse that makes it one", async () => {
    const deck = await createDeckPath(db, ploy, "Japanese");
    const { cards: [card] } = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "basic",
      fields: { front: "説明", back: "explanation" },
      now,
    });
    // A review Card with 7 lapses, Due now.
    await db
      .update(cards)
      .set({ state: CardState.Review, lapses: 7, reps: 20, stability: 2, difficulty: 8, due: now, lastReview: new Date("2026-09-29T03:00:00Z"), scheduledDays: 2 })
      .where(eq(cards.id, card.id));

    const result = await recordReview(db, { userId: ploy, now, cardId: card.id, rating: Rating.Again, scheduler });
    expect(result.becameLeech).toBe(true);
    const [tag] = await db.select().from(tags);
    expect(tag.name).toBe("leech");
    expect(await db.select().from(noteTags)).toHaveLength(1);

    const queue = await getStudyQueue(db, { userId: ploy, timeZone, now: new Date(now.getTime() + 60 * 60 * 1000), deckId: deck.id, scheduler });
    expect(queue[0]?.isLeech).toBe(true);
  });

  it("refuses to review another User's Card", async () => {
    const deck = await createDeckPath(db, other, "Theirs");
    const { cards: [card] } = await createNote(db, {
      userId: other,
      deckId: deck.id,
      noteType: "basic",
      fields: { front: "a", back: "b" },
      now,
    });
    await expect(recordReview(db, { userId: ploy, now, cardId: card.id, rating: Rating.Good })).rejects.toBeInstanceOf(
      NotFoundError
    );
  });
});
