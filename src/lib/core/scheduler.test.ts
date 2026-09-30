import { describe, expect, it } from "vitest";
import {
  CardState,
  createScheduler,
  isRating,
  newCardSchedule,
  Rating,
  RATINGS,
  type CardSchedule,
} from "./scheduler";

const scheduler = createScheduler({ enable_fuzz: false });
const start = new Date("2026-09-30T02:00:00Z");
const MINUTE = 60_000;
const DAY = 86_400_000;

/** New → Easy puts a Card straight into Review; then review it again when Due. */
function reviewCard(): CardSchedule {
  const learned = scheduler.review(newCardSchedule(start), Rating.Easy, start).card;
  expect(learned.state).toBe(CardState.Review);
  return scheduler.review(learned, Rating.Good, learned.due).card;
}

describe("newCardSchedule", () => {
  it("is New, Due now, never reviewed", () => {
    const card = newCardSchedule(start);
    expect(card).toMatchObject({ state: CardState.New, reps: 0, lapses: 0, lastReview: null });
    expect(card.due.getTime()).toBe(start.getTime());
  });
});

describe("review", () => {
  it("a new Card rated Good moves out of New", () => {
    const { card, log } = scheduler.review(newCardSchedule(start), Rating.Good, start);
    expect(card.state).not.toBe(CardState.New);
    expect(card.state).toBe(CardState.Learning);
    expect(card.reps).toBe(1);
    expect(card.lastReview?.getTime()).toBe(start.getTime());
    expect(card.due.getTime()).toBeGreaterThan(start.getTime());
    // The Review Log records the state before the Review.
    expect(log).toMatchObject({ rating: Rating.Good, state: CardState.New, reviewedAt: start });
  });

  it("follows the learning steps and graduates to Review", () => {
    const first = scheduler.review(newCardSchedule(start), Rating.Good, start).card;
    expect(first.due.getTime() - start.getTime()).toBe(10 * MINUTE);
    const second = scheduler.review(first, Rating.Good, first.due).card;
    expect(second.state).toBe(CardState.Review);
    expect(second.scheduledDays).toBeGreaterThanOrEqual(1);
  });

  it("Again on a review Card counts a lapse and moves it to Relearning", () => {
    const card = reviewCard();
    const { card: lapsed, log } = scheduler.review(card, Rating.Again, card.due);
    expect(lapsed.lapses).toBe(card.lapses + 1);
    expect(lapsed.state).toBe(CardState.Relearning);
    expect(log.state).toBe(CardState.Review);
    expect(log.rating).toBe(Rating.Again);
  });

  it("is deterministic with fuzz off", () => {
    const card = reviewCard();
    const a = scheduler.review(card, Rating.Good, card.due);
    const b = createScheduler({ enable_fuzz: false }).review(card, Rating.Good, card.due);
    expect(a).toEqual(b);
  });

  it("does not change the Card it was given", () => {
    const card = newCardSchedule(start);
    const copy = structuredClone(card);
    scheduler.review(card, Rating.Good, start);
    expect(card).toEqual(copy);
  });

  it("rejects a Rating outside 1–4", () => {
    expect(() => scheduler.review(newCardSchedule(start), 0 as Rating, start)).toThrow(RangeError);
    expect(() => scheduler.review(newCardSchedule(start), 5 as Rating, start)).toThrow(RangeError);
  });

  it("accepts custom FSRS parameters", () => {
    const noSteps = createScheduler({ enable_fuzz: false, learning_steps: [] });
    const { card } = noSteps.review(newCardSchedule(start), Rating.Good, start);
    expect(card.state).toBe(CardState.Review);
  });
});

describe("preview", () => {
  it("returns one outcome per Rating, in button order", () => {
    const preview = scheduler.preview(newCardSchedule(start), start);
    expect(preview.map((p) => p.rating)).toEqual([...RATINGS]);
    expect(preview.find((p) => p.rating === Rating.Again)?.intervalMs).toBe(MINUTE);
  });

  it("orders Again ≤ Hard ≤ Good ≤ Easy for a review Card", () => {
    const card = reviewCard();
    const now = card.due;
    const intervals = scheduler.preview(card, now).map((p) => p.intervalMs);
    const sorted = [...intervals].sort((a, b) => a - b);
    expect(intervals).toEqual(sorted);
    expect(intervals[0]).toBeLessThan(DAY); // Again → relearning step
    expect(intervals[3]).toBeGreaterThan(intervals[0]);
  });

  it("matches what review would do", () => {
    const card = reviewCard();
    const now = new Date(card.due.getTime() + 2 * DAY);
    for (const { rating, due } of scheduler.preview(card, now)) {
      expect(scheduler.review(card, rating, now).card.due).toEqual(due);
    }
  });
});

describe("isRating", () => {
  it("accepts 1–4 only", () => {
    expect([0, 1, 2, 3, 4, 5, "3"].map(isRating)).toEqual([false, true, true, true, true, false, false]);
  });
});
