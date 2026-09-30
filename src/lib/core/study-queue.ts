/**
 * The Study Session queue and the Home screen counts, following Anki's
 * order: Due learning/relearning Cards first, then Due review Cards (up to
 * the Deck's review limit), then New Cards (up to the Deck's new limit).
 * Suspended Cards never appear.
 */
import { CardState } from "./scheduler";
import { DEFAULT_TIME_ZONE, isWithinDay, studyDay, type DayRange } from "./study-day";

/** The fields of a `cards` row the queue needs. Extra fields are kept and returned. */
export interface QueueCard {
  id: string;
  noteId: string;
  ord: number;
  state: CardState;
  due: Date;
  suspended: boolean;
}

export interface DeckLimits {
  newPerDay: number;
  reviewsPerDay: number;
}

/** Anki's defaults: 20 new Cards and 200 reviews per day. */
export const DEFAULT_DECK_LIMITS: Readonly<DeckLimits> = Object.freeze({ newPerDay: 20, reviewsPerDay: 200 });

/** Anki's default learn-ahead limit, in minutes. */
export const DEFAULT_LEARN_AHEAD_MINUTES = 20;

/** New Cards and reviews already done in the current study day (counted from the Review Log). */
export interface DoneToday {
  newCards: number;
  reviews: number;
}

export interface StudyQueueInput<T extends QueueCard> {
  /** The Cards of the Deck and all its Subdecks. */
  cards: readonly T[];
  /** The limits of the Deck being studied. */
  limits?: DeckLimits;
  doneToday?: DoneToday;
  now: Date;
  timeZone?: string;
  /**
   * Like Anki's "learn ahead limit": learning Cards due within this many
   * minutes are shown once nothing else is left, instead of making the User
   * wait for them.
   */
  learnAheadMinutes?: number;
}

export interface StudyCounts {
  new: number;
  learning: number;
  /** Review Cards Due today. */
  due: number;
}

interface QueueParts<T> {
  learningDue: T[];
  learningAhead: T[];
  reviews: T[];
  newCards: T[];
}

const isLearning = (card: QueueCard) =>
  card.state === CardState.Learning || card.state === CardState.Relearning;

function byDueThenId(a: QueueCard, b: QueueCard): number {
  return a.due.getTime() - b.due.getTime() || compareIds(a.id, b.id);
}

/** Anki's "order added": creation time (a New Card's due), then Note, then ord, so Siblings stay together. */
function byOrderAdded(a: QueueCard, b: QueueCard): number {
  return (
    a.due.getTime() - b.due.getTime() || compareIds(a.noteId, b.noteId) || a.ord - b.ord || compareIds(a.id, b.id)
  );
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function remaining(limit: number, done: number): number {
  return Math.max(0, limit - done);
}

function splitQueue<T extends QueueCard>(input: StudyQueueInput<T>): QueueParts<T> {
  const {
    cards,
    limits = DEFAULT_DECK_LIMITS,
    doneToday = { newCards: 0, reviews: 0 },
    now,
    timeZone = DEFAULT_TIME_ZONE,
    learnAheadMinutes = DEFAULT_LEARN_AHEAD_MINUTES,
  } = input;
  const nowMs = now.getTime();
  const learnAheadCutoff = nowMs + learnAheadMinutes * 60_000;
  // Anki counts a review Card as Due for the whole study day it falls in,
  // so one Due at 10:00 tomorrow becomes available when that day starts at 04:00.
  const reviewCutoff = studyDay(now, timeZone).end.getTime();

  const active = cards.filter((card) => !card.suspended);
  const learning = active.filter(isLearning).sort(byDueThenId);
  const reviews = active
    .filter((card) => card.state === CardState.Review && card.due.getTime() < reviewCutoff)
    .sort(byDueThenId)
    .slice(0, remaining(limits.reviewsPerDay, doneToday.reviews));
  const newCards = active
    .filter((card) => card.state === CardState.New)
    .sort(byOrderAdded)
    .slice(0, remaining(limits.newPerDay, doneToday.newCards));

  return {
    learningDue: learning.filter((card) => card.due.getTime() <= nowMs),
    learningAhead: learning.filter((card) => card.due.getTime() > nowMs && card.due.getTime() <= learnAheadCutoff),
    reviews,
    newCards,
  };
}

/**
 * Keep Siblings apart when possible (a light version of Anki's "bury
 * siblings"): if a Card is a Sibling of the one before it, swap it with the
 * next Card from a different Note.
 */
export function spreadSiblings<T extends Pick<QueueCard, "noteId">>(queue: readonly T[]): T[] {
  const result = [...queue];
  for (let i = 1; i < result.length; i++) {
    const previousNote = result[i - 1].noteId;
    if (result[i].noteId !== previousNote) continue;
    const j = result.findIndex((card, index) => index > i && card.noteId !== previousNote);
    if (j === -1) break;
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The ordered Study Session queue for a Deck (and its Subdecks). */
export function buildStudyQueue<T extends QueueCard>(input: StudyQueueInput<T>): T[] {
  const parts = splitQueue(input);
  return spreadSiblings([...parts.learningDue, ...parts.reviews, ...parts.newCards, ...parts.learningAhead]);
}

/** The Home screen counts for a Deck (and its Subdecks), after the Deck's daily limits. */
export function countStudyCards<T extends QueueCard>(input: StudyQueueInput<T>): StudyCounts {
  const parts = splitQueue(input);
  return {
    new: parts.newCards.length,
    learning: parts.learningDue.length + parts.learningAhead.length,
    due: parts.reviews.length,
  };
}

/**
 * How many new Cards and reviews count against today's limits, from the
 * Review Log. A Review Log entry holds the Card's state before the Review, so
 * a New entry is a new Card introduced and a Review entry is one review done.
 * Learning and relearning steps count toward neither, as in Anki.
 */
export function countDoneToday(
  logs: readonly { state: CardState; reviewedAt: Date }[],
  day: DayRange,
): DoneToday {
  const today = logs.filter((log) => isWithinDay(log.reviewedAt, day));
  return {
    newCards: today.filter((log) => log.state === CardState.New).length,
    reviews: today.filter((log) => log.state === CardState.Review).length,
  };
}
