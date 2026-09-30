/**
 * FSRS scheduling: a thin wrapper over ts-fsrs, the official TypeScript FSRS
 * library. All maths stays in ts-fsrs; this file only converts between its
 * types and the shapes of our `cards` and `review_logs` rows (camelCase, as
 * Drizzle returns them).
 */
import {
  createEmptyCard,
  fsrs,
  Rating as FsrsRating,
  State as FsrsState,
  type Card as FsrsCard,
  type FSRSParameters,
  type Grade,
  type ReviewLog as FsrsReviewLog,
} from "ts-fsrs";

/** A Rating given in a Review. Stored as 1–4 in `review_logs.rating`. */
export const Rating = { Again: 1, Hard: 2, Good: 3, Easy: 4 } as const;
export type Rating = (typeof Rating)[keyof typeof Rating];
export const RATINGS: readonly Rating[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

/** A Card's FSRS state. Stored as 0–3 in `cards.state` and `review_logs.state` (same numbers as ts-fsrs). */
export const CardState = { New: 0, Learning: 1, Review: 2, Relearning: 3 } as const;
export type CardState = (typeof CardState)[keyof typeof CardState];

/** The schedule columns of a `cards` row. */
export interface CardSchedule {
  state: CardState;
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  /** Which (re)learning step the Card is on; ts-fsrs needs it to pick the next step. */
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview: Date | null;
}

/**
 * One Review Log entry as ts-fsrs records it: `state`, `stability`,
 * `difficulty` and `scheduledDays` are the Card's values *before* this
 * Review. The caller adds cardId, userId, durationMs and origin.
 */
export interface ReviewLogEntry {
  rating: Rating;
  state: CardState;
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  lastElapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reviewedAt: Date;
}

export interface ReviewResult {
  card: CardSchedule;
  log: ReviewLogEntry;
}

/** What one rating button would do, shown before the User answers. */
export interface RatingPreview {
  rating: Rating;
  due: Date;
  /** Time from `now` until the Card would be Due again. */
  intervalMs: number;
}

export type SchedulerParams = Partial<FSRSParameters>;

/**
 * ts-fsrs defaults (FSRS-6 weights, 90% desired retention, learning steps
 * 1m/10m, relearning step 10m), plus fuzz on as in Anki so Cards added
 * together do not stay Due on the same days. Tests pass `enable_fuzz: false`.
 */
export const DEFAULT_SCHEDULER_PARAMS: Readonly<SchedulerParams> = Object.freeze({ enable_fuzz: true });

export interface Scheduler {
  review(card: CardSchedule, rating: Rating, now: Date): ReviewResult;
  preview(card: CardSchedule, now: Date): RatingPreview[];
}

export function isRating(value: unknown): value is Rating {
  return typeof value === "number" && (RATINGS as readonly number[]).includes(value);
}

function toCardState(state: FsrsState): CardState {
  switch (state) {
    case FsrsState.New:
      return CardState.New;
    case FsrsState.Learning:
      return CardState.Learning;
    case FsrsState.Review:
      return CardState.Review;
    case FsrsState.Relearning:
      return CardState.Relearning;
  }
}

function toFsrsState(state: CardState): FsrsState {
  const states = [FsrsState.New, FsrsState.Learning, FsrsState.Review, FsrsState.Relearning] as const;
  return states[state];
}

function toFsrsGrade(rating: Rating): Grade {
  const grades = [FsrsRating.Again, FsrsRating.Hard, FsrsRating.Good, FsrsRating.Easy] as const;
  return grades[rating - 1];
}

function toRating(rating: FsrsRating): Rating {
  if (!isRating(rating)) throw new RangeError(`Unexpected ts-fsrs rating ${rating}`);
  return rating;
}

function fromFsrsCard(card: FsrsCard): CardSchedule {
  return {
    state: toCardState(card.state),
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ?? null,
  };
}

function toFsrsCard(card: CardSchedule): FsrsCard {
  return {
    state: toFsrsState(card.state),
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsedDays,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    last_review: card.lastReview ?? undefined,
  };
}

function fromFsrsLog(log: FsrsReviewLog): ReviewLogEntry {
  return {
    rating: toRating(log.rating),
    state: toCardState(log.state),
    due: log.due,
    stability: log.stability,
    difficulty: log.difficulty,
    elapsedDays: log.elapsed_days,
    lastElapsedDays: log.last_elapsed_days,
    scheduledDays: log.scheduled_days,
    learningSteps: log.learning_steps,
    reviewedAt: log.review,
  };
}

/** The schedule of a Card that has never been reviewed: New, and Due at `now`. */
export function newCardSchedule(now: Date): CardSchedule {
  return fromFsrsCard(createEmptyCard(now));
}

export function createScheduler(params: SchedulerParams = DEFAULT_SCHEDULER_PARAMS): Scheduler {
  const engine = fsrs(params);
  return {
    review(card, rating, now) {
      if (!isRating(rating)) throw new RangeError(`Rating must be 1–4, got ${String(rating)}`);
      const { card: next, log } = engine.next(toFsrsCard(card), now, toFsrsGrade(rating));
      return { card: fromFsrsCard(next), log: fromFsrsLog(log) };
    },
    preview(card, now) {
      const outcomes = engine.repeat(toFsrsCard(card), now);
      return RATINGS.map((rating) => {
        const due = outcomes[toFsrsGrade(rating)].card.due;
        return { rating, due, intervalMs: due.getTime() - now.getTime() };
      });
    },
  };
}
