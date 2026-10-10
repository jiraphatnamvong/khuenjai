import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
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
  CardState,
  type NoteType,
  type OtherSense,
  Rating,
  type RatingPreview,
  type Scheduler,
} from "@/lib/core";
import { NotFoundError, findOtherSenses } from "./notes";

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
  /** The word's other Senses, kept so the Card can be drawn again after an edit. */
  otherSenses: OtherSense[];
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

  const senses = await findOtherSenses(db, {
    userId,
    noteIds: [...new Set(queue.filter((c) => c.ord === 0).map((c) => c.noteId))],
  });

  return queue.map(({ note, ...card }) => {
    const otherSenses = senses.get(note.id) ?? [];
    return {
      id: card.id,
      noteId: card.noteId,
      ord: card.ord,
      state: card.state,
      deckId: note.deckId,
      noteType: note.noteType,
      ...renderCard(note.noteType, note.fields, card.ord, otherSenses),
      otherSenses,
      isLeech: leeches.has(note.id),
      previews: scheduler.preview(toSchedule(card), now),
    };
  });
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

    const becameLeech = reviewMadeLeech(card.lapses, next.lapses);
    let addedLeechTag = false;
    if (becameLeech) {
      const [tag] = await tx
        .insert(tags)
        .values({ userId, name: LEECH_TAG })
        .onConflictDoUpdate({ target: [tags.userId, tags.name], set: { name: LEECH_TAG } })
        .returning();
      const added = await tx
        .insert(noteTags)
        .values({ noteId: card.noteId, tagId: tag.id })
        .onConflictDoNothing()
        .returning({ noteId: noteTags.noteId });
      addedLeechTag = added.length > 0;
    }

    const [saved] = await tx
      .insert(reviewLogs)
      .values({ ...log, cardId: card.id, userId, cardDue: card.due, addedLeechTag, durationMs, origin: "app" })
      .returning({ id: reviewLogs.id });

    return { card: updated, becameLeech, reviewLogId: saved.id };
  });
}

/** The Review can no longer be undone: it isn't the Card's latest one, or it is gone. */
export class UndoError extends Error {}

/**
 * Undoes a Review (Anki's Undo): the Card gets back exactly the schedule it
 * had before, and the Review Log entry is deleted, so today's counts and
 * limits are as if it never happened. Only the Card's latest Review can be
 * undone, and a "leech" Tag that Review added is taken off again.
 *
 * The Review Log keeps the Card's values from before the Review (ts-fsrs,
 * plus its due time in card_due).
 * What it doesn't keep is worked out: one Review fewer, and one lapse fewer
 * when Again was pressed on a Review Card. ts-fsrs's `due` in the log is the
 * Card's last Review before this one, so it restores `last_review` exactly.
 */
export async function undoReview(
  db: Db,
  { userId, reviewLogId }: { userId: string; reviewLogId: string }
): Promise<{ cardId: string }> {
  return db.transaction(async (tx) => {
    const [log] = await tx
      .select()
      .from(reviewLogs)
      .where(and(eq(reviewLogs.id, reviewLogId), eq(reviewLogs.userId, userId)));
    if (!log) throw new UndoError("Review not found.");
    const [card] = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.id, log.cardId), eq(cards.userId, userId)))
      .for("update");
    if (!card) throw new UndoError("Card not found.");

    const [latest] = await tx
      .select({ id: reviewLogs.id })
      .from(reviewLogs)
      .where(eq(reviewLogs.cardId, card.id))
      .orderBy(desc(reviewLogs.reviewedAt), desc(reviewLogs.id))
      .limit(1);
    if (latest?.id !== log.id) throw new UndoError("Only the Card's latest Review can be undone.");
    const wasNew = log.state === CardState.New;
    // Without card_due (Reviews saved before migration 0007) only a New Card's due time is known.
    if (!log.cardDue && !wasNew) throw new UndoError("This Review was saved before Undo existed.");

    const lapsed = log.rating === Rating.Again && log.state === CardState.Review;
    const lapses = Math.max(0, card.lapses - (lapsed ? 1 : 0));
    await tx
      .update(cards)
      .set({
        state: log.state,
        due: log.cardDue ?? log.due,
        stability: log.stability,
        difficulty: log.difficulty,
        elapsedDays: log.lastElapsedDays,
        scheduledDays: log.scheduledDays,
        learningSteps: log.learningSteps,
        reps: Math.max(0, card.reps - 1),
        lapses,
        lastReview: wasNew ? null : log.due,
      })
      .where(eq(cards.id, card.id));
    await tx.delete(reviewLogs).where(eq(reviewLogs.id, log.id));

    if (log.addedLeechTag) {
      await tx.delete(noteTags).where(
        and(
          eq(noteTags.noteId, card.noteId),
          sql`${noteTags.tagId} in (select id from ${tags} where user_id = ${userId} and lower(name) = ${LEECH_TAG})`
        )
      );
    }
    return { cardId: card.id };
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
