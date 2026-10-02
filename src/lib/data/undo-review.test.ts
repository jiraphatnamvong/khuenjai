import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { cards, noteTags, reviewLogs, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { CardState, Rating, createScheduler } from "@/lib/core";
import { createDeckPath } from "./decks";
import { createNote } from "./notes";
import { UndoError, recordReview, undoReview } from "./study";

const now = new Date("2026-10-01T03:00:00Z");
const later = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
const scheduler = createScheduler({ enable_fuzz: false });
const ploy = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

let db: Db;
let cardId: string;

/** Everything that decides when a Card comes back. */
const schedule = async () => {
  const [c] = await db.select().from(cards).where(eq(cards.id, cardId));
  const { state, due, stability, difficulty, elapsedDays, scheduledDays, learningSteps, reps, lapses, lastReview } = c;
  return { state, due, stability, difficulty, elapsedDays, scheduledDays, learningSteps, reps, lapses, lastReview };
};
const review = (rating: Rating, at: Date) => recordReview(db, { userId: ploy, now: at, cardId, rating, scheduler });

beforeEach(async () => {
  ({ db } = await createTestDb());
  await db.insert(users).values([
    { id: ploy, email: "ploy@example.com" },
    { id: other, email: "other@example.com" },
  ]);
  const deck = await createDeckPath(db, ploy, "English");
  const { cards: made } = await createNote(db, {
    userId: ploy,
    deckId: deck.id,
    noteType: "basic",
    fields: { front: "fabulous", back: "ยอดเยี่ยม" },
    now,
  });
  cardId = made[0].id;
});

describe("undoReview", () => {
  it("puts a New Card back exactly as it was and deletes the Review Log entry", async () => {
    const before = await schedule();
    const { reviewLogId } = await review(Rating.Good, now);
    await undoReview(db, { userId: ploy, reviewLogId });
    expect(await schedule()).toEqual(before);
    expect(await db.select().from(reviewLogs)).toHaveLength(0);
  });

  it("restores the schedule after a lapse (Again on a Review Card), one Review at a time", async () => {
    await review(Rating.Good, now);
    await review(Rating.Good, later(0.01));
    await review(Rating.Good, later(3));
    const beforeLapse = await schedule();
    expect(beforeLapse.state).toBe(CardState.Review);

    const { reviewLogId } = await review(Rating.Again, later(20));
    expect((await schedule()).lapses).toBe(beforeLapse.lapses + 1);
    await undoReview(db, { userId: ploy, reviewLogId });
    expect(await schedule()).toEqual(beforeLapse);
  });

  it("undoes only the Card's latest Review, and only the User's own", async () => {
    const first = await review(Rating.Good, now);
    const second = await review(Rating.Good, later(0.01));
    await expect(undoReview(db, { userId: ploy, reviewLogId: first.reviewLogId })).rejects.toThrow(UndoError);
    await expect(undoReview(db, { userId: other, reviewLogId: second.reviewLogId })).rejects.toThrow(UndoError);
    await undoReview(db, { userId: ploy, reviewLogId: second.reviewLogId });
    await undoReview(db, { userId: ploy, reviewLogId: first.reviewLogId });
    expect((await schedule()).state).toBe(CardState.New);
  });

  it("takes the 'leech' Tag off again when the undone lapse made the Note a Leech", async () => {
    await review(Rating.Good, now);
    await review(Rating.Good, later(0.01));
    await review(Rating.Good, later(3));
    // Seven lapses so far: the next one makes it a Leech.
    await db.update(cards).set({ lapses: 7 }).where(eq(cards.id, cardId));
    const { reviewLogId, becameLeech } = await review(Rating.Again, later(20));
    expect(becameLeech).toBe(true);
    expect(await db.select().from(noteTags)).toHaveLength(1);

    await undoReview(db, { userId: ploy, reviewLogId });
    expect(await db.select().from(noteTags)).toHaveLength(0);
    expect((await schedule()).lapses).toBe(7);
  });

  it("keeps a 'leech' Tag the Note already had (a later lapse that re-tags it adds nothing)", async () => {
    await review(Rating.Good, now);
    await review(Rating.Good, later(0.01));
    await review(Rating.Good, later(3));
    await db.update(cards).set({ lapses: 7 }).where(eq(cards.id, cardId));
    await review(Rating.Again, later(20)); // lapse 8: tagged
    await review(Rating.Good, later(20.01));
    await review(Rating.Good, later(25));
    await db.update(cards).set({ lapses: 11 }).where(eq(cards.id, cardId));
    const { reviewLogId, becameLeech } = await review(Rating.Again, later(60)); // lapse 12: already tagged
    expect(becameLeech).toBe(true);

    await undoReview(db, { userId: ploy, reviewLogId });
    expect(await db.select().from(noteTags)).toHaveLength(1);
  });

  it("restores the last Review time even when earlier Reviews have no log (an imported Card)", async () => {
    await review(Rating.Good, now);
    await review(Rating.Good, later(0.01));
    await review(Rating.Good, later(3));
    const before = await schedule();
    // The earlier Review Log is gone, as for a Card imported without its history.
    await db.delete(reviewLogs);
    const { reviewLogId } = await review(Rating.Good, later(20));
    await undoReview(db, { userId: ploy, reviewLogId });
    expect(await schedule()).toEqual(before);
  });
});
