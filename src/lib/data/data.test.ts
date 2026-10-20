import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { cards, decks, noteTags, reviewLogs, tags, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { CardState, Rating, createScheduler } from "@/lib/core";
import { createDeckPath, getDeckTree } from "./decks";
import {
  MissingFieldsError,
  NotFoundError,
  createNote,
  deleteNote,
  findDuplicates,
  getNoteForEdit,
  listDeckNames,
  listTagNames,
  updateNote,
} from "./notes";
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
    const cat = queue.find((c) => c.question[0].html === "猫");
    expect(cat).toMatchObject({ question: [{ field: "front", html: "猫" }], answer: [{ field: "back", html: "แมว" }], isLeech: false });
    expect(cat?.previews.map((p) => p.rating)).toEqual([1, 2, 3, 4]);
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

describe("Vocabulary Notes", () => {
  const fabulous = {
    word: "fabulous",
    part_of_speech: "adj.",
    pronunciation: "FAB-yuh-lus",
    meaning_th: "ยอดเยี่ยม",
    example: "She looked fabulous.",
  };

  it("makes only Recognition unless Production is ticked, and keeps exactly the Note Type's fields", async () => {
    const deck = await createDeckPath(db, ploy, "English::Adjectives");
    const plain = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "vocabulary", fields: fabulous, now });
    expect(plain.cards.map((c) => c.ord)).toEqual([0]);
    expect(Object.keys(plain.note.fields)).toHaveLength(12);

    const both = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "vocabulary",
      fields: { ...fabulous, word: "superb", add_production: "y", front: "stray" } as never,
      now,
    });
    expect(both.cards.map((c) => c.ord).sort()).toEqual([0, 1]);
    expect(both.note.fields).not.toHaveProperty("front");
  });

  it("keeps a verb's Past tense and Past participle when it is saved and edited", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const run = { word: "run", meaning_th: "วิ่ง", past_tense: "<b>ran</b><script>x</script>", past_participle: "run" };
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "vocabulary", fields: run, now });
    expect(note.fields).toMatchObject({ past_tense: "<b>ran</b>", past_participle: "run" });

    await updateNote(db, {
      userId: ploy,
      noteId: note.id,
      deckId: deck.id,
      fields: { ...run, past_tense: "ran", past_participle: "run" },
      tags: [],
      now,
    });
    const saved = await getNoteForEdit(db, { userId: ploy, noteId: note.id });
    expect(saved.fields).toMatchObject({ past_tense: "ran", past_participle: "run" });
  });

  it("refuses a Note without its required fields", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    await expect(
      createNote(db, { userId: ploy, deckId: deck.id, noteType: "vocabulary", fields: { word: "fabulous" }, now })
    ).rejects.toThrow(MissingFieldsError);
    await expect(
      createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "<br>", back: "x" }, now })
    ).rejects.toThrow(MissingFieldsError);
  });
});

describe("updateNote", () => {
  it("saves fields, Deck and Tags, keeping the Recognition Card's schedule", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const adjectives = await createDeckPath(db, ploy, "English::Adjectives");
    const {
      note,
      cards: [card],
    } = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "vocabulary",
      fields: { word: "fabulous", meaning_th: "ยอดเยี่ยม" },
      tags: ["adjectives"],
      now,
    });
    await recordReview(db, { userId: ploy, now, cardId: card.id, rating: Rating.Good, scheduler });
    const [before] = await db.select().from(cards).where(eq(cards.id, card.id));

    await updateNote(db, {
      userId: ploy,
      noteId: note.id,
      deckId: adjectives.id,
      fields: { word: "fabulous", meaning_th: "ยอดเยี่ยม, สุดเจ๋ง<script>x</script>" },
      tags: ["Adjectives", "B2"],
      now: new Date(now.getTime() + 60_000),
    });

    const edited = await getNoteForEdit(db, { userId: ploy, noteId: note.id });
    expect(edited.fields.meaning_th).toBe("ยอดเยี่ยม, สุดเจ๋ง");
    expect(edited.deckName).toBe("English::Adjectives");
    expect(edited.tags).toEqual(["adjectives", "B2"]);
    expect(edited.cards).toHaveLength(1);
    const [after] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(after.due).toEqual(before.due);
    expect(after.reps).toBe(1);
  });

  it("adds the Production Card when ticked and deletes it, with its Review Log, when unticked", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const fields = { word: "fabulous", meaning_th: "ยอดเยี่ยม" };
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "vocabulary", fields, now });

    const on = await updateNote(db, {
      userId: ploy,
      noteId: note.id,
      deckId: deck.id,
      fields: { ...fields, add_production: "y" },
      now,
    });
    expect(on.addedCards).toBe(1);
    const production = (await getNoteForEdit(db, { userId: ploy, noteId: note.id })).cards.find((c) => c.ord === 1);
    expect(production).toMatchObject({ state: CardState.New, reps: 0 });
    await recordReview(db, { userId: ploy, now, cardId: production!.id, rating: Rating.Good, scheduler });

    const off = await updateNote(db, { userId: ploy, noteId: note.id, deckId: deck.id, fields, now });
    expect(off.removedCards).toBe(1);
    expect((await getNoteForEdit(db, { userId: ploy, noteId: note.id })).cards.map((c) => c.ord)).toEqual([0]);
    expect(await db.select().from(reviewLogs).where(eq(reviewLogs.cardId, production!.id))).toHaveLength(0);
  });

  it("refuses another User's Note and another User's Deck", async () => {
    const mine = await createDeckPath(db, ploy, "English");
    const theirs = await createDeckPath(db, other, "Theirs");
    const { note } = await createNote(db, {
      userId: ploy,
      deckId: mine.id,
      noteType: "basic",
      fields: { front: "a", back: "b" },
      now,
    });
    await expect(
      updateNote(db, { userId: other, noteId: note.id, deckId: theirs.id, fields: { front: "x" }, now })
    ).rejects.toThrow(NotFoundError);
    await expect(
      updateNote(db, { userId: ploy, noteId: note.id, deckId: theirs.id, fields: { front: "x" }, now })
    ).rejects.toThrow(NotFoundError);
    await expect(getNoteForEdit(db, { userId: other, noteId: note.id })).rejects.toThrow(NotFoundError);
  });
});

describe("deleteNote", () => {
  it("deletes the Note with its Cards, only for its owner", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const { note } = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "basic_reversed",
      fields: { front: "a", back: "b" },
      now,
    });
    await expect(deleteNote(db, { userId: other, noteId: note.id })).rejects.toThrow(NotFoundError);
    await deleteNote(db, { userId: ploy, noteId: note.id });
    expect(await db.select().from(cards).where(eq(cards.noteId, note.id))).toHaveLength(0);
  });
});

describe("findDuplicates", () => {
  it("matches the first field's text ignoring tags, spaces and case, within the User's own Notes", async () => {
    const deck = await createDeckPath(db, ploy, "English::Adjectives");
    const vocab = (word: string, userId = ploy, deckId = deck.id) =>
      createNote(db, { userId, deckId, noteType: "vocabulary", fields: { word, meaning: "x" }, now });
    const { note } = await vocab("<b>Fabulous</b>");
    await vocab("fabulously");
    const theirDeck = await createDeckPath(db, other, "Theirs");
    await vocab("fabulous", other, theirDeck.id);

    const find = (firstFieldHtml: string, excludeNoteId?: string) =>
      findDuplicates(db, { userId: ploy, noteType: "vocabulary", firstFieldHtml, excludeNoteId });
    expect(await find("  fabulous ")).toEqual([
      { id: note.id, deckId: deck.id, deckName: "English::Adjectives", sense: expect.objectContaining({ meaning: "x" }) },
    ]);
    expect(await find("fabulous", note.id)).toEqual([]);
    expect(await find("100%")).toEqual([]);
    expect(await findDuplicates(db, { userId: ploy, noteType: "basic", firstFieldHtml: "fabulous" })).toEqual([]);
  });

  it("compares Basic and Basic (and reversed card) with each other, as they share the Front", async () => {
    const deck = await createDeckPath(db, ploy, "Japanese");
    await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "猫", back: "แมว" }, now });
    expect(await findDuplicates(db, { userId: ploy, noteType: "basic_reversed", firstFieldHtml: "猫" })).toHaveLength(1);
  });
});

describe("Senses", () => {
  const vocab = (deckId: string, fields: Record<string, string>, seconds: number, userId = ploy) =>
    createNote(db, {
      userId,
      deckId,
      noteType: "vocabulary",
      fields,
      now: new Date(now.getTime() - seconds * 1000),
    });

  it("a Recognition Card lists the other Vocabulary Notes with the same Word, in any Deck, oldest first", async () => {
    const business = await createDeckPath(db, ploy, "English::Business");
    const daily = await createDeckPath(db, ploy, "Daily");
    const manage = await vocab(business.id, { word: "run", meaning_th: "จัดการ", example: "She <b>runs</b> a café." }, 30);
    await vocab(daily.id, { word: "Run", meaning_th: "วิ่ง" }, 20);
    await vocab(daily.id, { word: "run", meaning_th: "ทำงาน", add_production: "y" }, 10);
    await vocab(business.id, { word: "run out", meaning_th: "หมด" }, 5);
    await createNote(db, { userId: ploy, deckId: business.id, noteType: "basic", fields: { front: "run", back: "x" }, now });
    const theirs = await createDeckPath(db, other, "Theirs");
    await vocab(theirs.id, { word: "run", meaning_th: "ไหล" }, 1, other);

    const queue = await getStudyQueue(db, { userId: ploy, timeZone, now, deckId: business.id, scheduler });
    const card = queue.find((c) => c.noteId === manage.note.id);
    expect(card?.question.map((p) => p.field)).toEqual(["word", "sense_count", "example"]);
    expect(card?.question[1].html).toBe("3");
    expect(card?.otherSenses.map((o) => o.meaning_th)).toEqual(["วิ่ง", "ทำงาน"]);
    expect(card?.answer.at(-1)?.html).toContain("วิ่ง");

    const runOut = queue.find((c) => c.question[0].html === "run out");
    expect(runOut?.otherSenses).toEqual([]);
    expect(runOut?.question.map((p) => p.field)).toEqual(["word"]);
  });

  it("the duplicate check returns each Vocabulary match's Sense", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    await vocab(deck.id, { word: "lead", part_of_speech: "n.", meaning_th: "ตะกั่ว", meaning: "a metal" }, 10);
    const found = await findDuplicates(db, { userId: ploy, noteType: "vocabulary", firstFieldHtml: "Lead" });
    expect(found.map((d) => d.sense)).toEqual([
      { part_of_speech: "n.", pronunciation: "", meaning_th: "ตะกั่ว", meaning: "a metal" },
    ]);
  });
});

describe("lists for the editor", () => {
  it("lists the User's Decks by full name and their Tags", async () => {
    await createDeckPath(db, ploy, "Japanese::N5");
    const deck = await createDeckPath(db, ploy, "English");
    await createDeckPath(db, other, "Theirs");
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual(["English", "Japanese", "Japanese::N5"]);
    expect((await listDeckNames(db, ploy))[0]).toMatchObject({ fullName: "English", production: true });

    await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "basic",
      fields: { front: "a", back: "b" },
      tags: ["food", "a1"],
      now,
    });
    expect(await listTagNames(db, ploy)).toEqual(["a1", "food"]);
    expect(await listTagNames(db, other)).toEqual([]);
  });
});

describe("fixes from the CTO review", () => {
  it("finds duplicates whose first field has &, line breaks or extra spaces", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "rock & roll", back: "x" }, now });
    await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "give<br>up", back: "x" }, now });
    const find = (firstFieldHtml: string) => findDuplicates(db, { userId: ploy, noteType: "basic", firstFieldHtml });
    expect(await find("Rock &amp; Roll")).toHaveLength(1);
    expect(await find("give  up")).toHaveLength(1);
  });

  it("keeps a Note's Tags when an edit leaves them out", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const { note } = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "basic",
      fields: { front: "a", back: "b" },
      tags: ["food"],
      now,
    });
    await updateNote(db, { userId: ploy, noteId: note.id, deckId: deck.id, fields: { front: "a2", back: "b" }, now });
    expect((await getNoteForEdit(db, { userId: ploy, noteId: note.id })).tags).toEqual(["food"]);
  });

  it("matches Deck names without regard to case, as Anki does", async () => {
    const english = await createDeckPath(db, ploy, "English::Verbs");
    const again = await createDeckPath(db, ploy, "english::VERBS");
    expect(again.id).toBe(english.id);
    expect(await listDeckNames(db, ploy)).toHaveLength(2);
  });

  it("leaves no new Deck behind when the Note in the same transaction is refused", async () => {
    await expect(
      db.transaction(async (tx) => {
        const deck = await createDeckPath(tx, ploy, "Brand::New");
        return createNote(tx, { userId: ploy, deckId: deck.id, noteType: "vocabulary", fields: { word: "x" }, now });
      })
    ).rejects.toThrow(MissingFieldsError);
    expect(await listDeckNames(db, ploy)).toEqual([]);
  });
});

describe("getDeckTree totals", () => {
  it("counts all Cards and the review Cards Due in tomorrow's study day, Subdecks included", async () => {
    const parent = await createDeckPath(db, ploy, "Japanese");
    const sub = await createDeckPath(db, ploy, "Japanese::N5");
    await createDeckPath(db, ploy, "Empty");
    await addNotes(sub.id, [["猫", "แมว"], ["犬", "สุนัข"], ["本", "หนังสือ"]]);
    const all = await db.select().from(cards);
    // now is 10:00 Bangkok on 1 October; tomorrow's study day runs 04:00 2 Oct to 04:00 3 Oct.
    await db.update(cards).set({ state: CardState.Review, due: new Date("2026-10-02T05:00:00Z") }).where(eq(cards.id, all[0].id));
    await db.update(cards).set({ state: CardState.Review, due: new Date("2026-10-03T05:00:00Z") }).where(eq(cards.id, all[1].id));

    const tree = await getDeckTree(db, { userId: ploy, timeZone, now });
    const japanese = tree.find((n) => n.deck.id === parent.id)!;
    expect(japanese.deck.cardTotal).toBe(3);
    expect(japanese.deck.dueTomorrow).toBe(1);
    expect(japanese.children[0].deck.cardTotal).toBe(3);
    expect(tree.find((n) => n.deck.name === "Empty")!.deck.cardTotal).toBe(0);
  });
});
