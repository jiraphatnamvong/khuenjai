import { and, eq, gte, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { cards, decks, notes, noteTags, reviewLogs, tags } from "@/db/schema";
import {
  LEECH_TAG,
  buildStudyQueue,
  countDoneToday,
  createScheduler,
  deckAndSubdeckIds,
  renderCard,
  reviewMadeLeech,
  studyDay,
  type CardPart,
  type CardSchedule,
  type CardState,
  type NoteType,
  type Rating,
  type RatingPreview,
  type Scheduler,
} from "@/lib/core";
import { NotFoundError } from "./notes";

type Who = { userId: string; timeZone: string; now: Date };

export type StudyCard = {
  id: string;
  noteId: string;
  ord: number;
  state: CardState;
  deckId: string;
  noteType: NoteType;
  question: CardPart[];
  answer: CardPart[];
  isLeech: boolean;
  previews: RatingPreview[];
};

/**
 * The Study Session queue for a Deck and all its Subdecks: only Cards that are
 * Due, after the Deck's daily limits, in Anki's order. Each Card comes with
 * what its four Rating buttons would schedule.
 */
export async function getStudyQueue(
  db: Db,
  { userId, timeZone, now, deckId, scheduler = createScheduler() }: Who & { deckId: string; scheduler?: Scheduler }
): Promise<StudyCard[]> {
  const allDecks = await db.select().from(decks).where(eq(decks.userId, userId));
  const deck = allDecks.find((d) => d.id === deckId);
  if (!deck) throw new NotFoundError("Deck not found.");
  const deckIds = deckAndSubdeckIds(allDecks, deckId);
  const day = studyDay(now, timeZone);

  const [rows, logs, leechNotes] = await Promise.all([
    db
      .select({ card: cards, note: notes })
      .from(cards)
      .innerJoin(notes, eq(notes.id, cards.noteId))
      .where(and(eq(cards.userId, userId), inArray(notes.deckId, deckIds))),
    db
      .select({ state: reviewLogs.state, reviewedAt: reviewLogs.reviewedAt })
      .from(reviewLogs)
      .innerJoin(cards, eq(cards.id, reviewLogs.cardId))
      .innerJoin(notes, eq(notes.id, cards.noteId))
      .where(and(eq(reviewLogs.userId, userId), gte(reviewLogs.reviewedAt, day.start), inArray(notes.deckId, deckIds))),
    db
      .select({ noteId: noteTags.noteId })
      .from(noteTags)
      .innerJoin(tags, eq(tags.id, noteTags.tagId))
      .where(and(eq(tags.userId, userId), eq(tags.name, LEECH_TAG))),
  ]);

  const leeches = new Set(leechNotes.map((l) => l.noteId));
  const queue = buildStudyQueue({
    cards: rows.map(({ card, note }) => ({ ...card, state: card.state as CardState, note })),
    limits: { newPerDay: deck.newPerDay, reviewsPerDay: deck.reviewsPerDay },
    doneToday: countDoneToday(
      logs.map((l) => ({ ...l, state: l.state as CardState })),
      day
    ),
    now,
    timeZone,
  });

  return queue.map(({ note, ...card }) => ({
    id: card.id,
    noteId: card.noteId,
    ord: card.ord,
    state: card.state,
    deckId: note.deckId,
    noteType: note.noteType,
    ...renderCard(note.noteType, note.fields, card.ord),
    isLeech: leeches.has(note.id),
    previews: scheduler.preview(toSchedule(card), now),
  }));
}

/**
 * Saves one Review: schedules the Card's next Due with FSRS, writes the
 * Review Log, and tags the Note "leech" when this lapse makes it one (Anki's
 * rule). Everything happens in one transaction.
 */
export async function recordReview(
  db: Db,
  {
    userId,
    now,
    cardId,
    rating,
    durationMs = null,
    scheduler = createScheduler(),
  }: Omit<Who, "timeZone"> & { cardId: string; rating: Rating; durationMs?: number | null; scheduler?: Scheduler }
) {
  return db.transaction(async (tx) => {
    const [card] = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.id, cardId), eq(cards.userId, userId)))
      .for("update");
    if (!card) throw new NotFoundError("Card not found.");

    const { card: next, log } = scheduler.review(toSchedule(card), rating, now);
    const [updated] = await tx.update(cards).set(next).where(eq(cards.id, card.id)).returning();
    await tx.insert(reviewLogs).values({ ...log, cardId: card.id, userId, durationMs, origin: "app" });

    const becameLeech = reviewMadeLeech(card.lapses, next.lapses);
    if (becameLeech) {
      const [tag] = await tx
        .insert(tags)
        .values({ userId, name: LEECH_TAG })
        .onConflictDoUpdate({ target: [tags.userId, tags.name], set: { name: LEECH_TAG } })
        .returning();
      await tx.insert(noteTags).values({ noteId: card.noteId, tagId: tag.id }).onConflictDoNothing();
    }

    return { card: updated, becameLeech };
  });
}

function toSchedule(card: typeof cards.$inferSelect): CardSchedule {
  return {
    state: card.state as CardState,
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsedDays,
    scheduledDays: card.scheduledDays,
    learningSteps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.lastReview,
  };
}
