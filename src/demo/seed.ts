import type { Db } from "@/db";
import { users } from "@/db/schema";
import type { CurrentUser } from "@/lib/auth/session";
import { createScheduler, newCardSchedule, Rating, type Scheduler } from "@/lib/core";
import { createDeckPath } from "@/lib/data/decks";
import { createNote } from "@/lib/data/notes";
import { recordReview } from "@/lib/data/study";
import { SAMPLE_NOTES } from "./sample-data";
import { demoUser } from "./user";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A small seeded random number generator (mulberry32), so every visit starts from the same history. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mostly Good, as real study goes: Again 8%, Hard 14%, Good 68%, Easy 10%. */
function rate(r: number): Rating {
  if (r < 0.08) return Rating.Again;
  if (r < 0.22) return Rating.Hard;
  if (r < 0.9) return Rating.Good;
  return Rating.Easy;
}

type Review = { at: number; rating: Rating; durationMs: number };

/**
 * A Card's Reviews, each made when the Card came Due (plus up to a few hours),
 * starting at time 0. Returns them with the Due time the last one leaves.
 */
function planReviews(scheduler: Scheduler, count: number, next: () => number): { reviews: Review[]; due: number } {
  let card = newCardSchedule(new Date(0));
  let at = (1 + next() * 60) * MINUTE;
  const reviews: Review[] = [];
  for (let n = 0; n < count; n++) {
    const review = { at, rating: rate(next()), durationMs: Math.round(3000 + next() * 9000) };
    reviews.push(review);
    card = scheduler.review(card, review.rating, new Date(at)).card;
    at = Math.max(card.due.getTime(), at + MINUTE) + next() * 3 * HOUR;
  }
  return { reviews, due: card.due.getTime() };
}

/**
 * Fills a fresh demo database: the demo User, the sample Notes, and a few
 * weeks of Reviews made through the real scheduler (recordReview), so Home
 * shows Cards Due today, Browse shows real intervals, and some Cards are
 * still New.
 *
 * Each Card's history is planned from time 0, then moved by whole days (so
 * every interval comes out the same when it is replayed) to end where the
 * demo wants it: Due earlier today, or Due in a few days. One Note in four is
 * never studied.
 */
export async function seedDemo(
  db: Db,
  { timeZone, uiLanguage, now = new Date() }: { timeZone: string; uiLanguage: "th" | "en"; now?: Date }
): Promise<CurrentUser> {
  const [user] = await db
    .insert(users)
    .values({ ...demoUser({ timeZone, uiLanguage }), createdAt: new Date(now.getTime() - 60 * DAY) })
    .returning();

  // No fuzz: a planned history replays to exactly the same schedule.
  const scheduler = createScheduler({ enable_fuzz: false });
  const next = random(20261220);
  const t = now.getTime();

  for (const [i, sample] of SAMPLE_NOTES.entries()) {
    const kind = (["due", "later", "due", "new"] as const)[i % 4];
    const deck = await createDeckPath(db, user.id, sample.deck);
    const note = { userId: user.id, deckId: deck.id, noteType: sample.noteType, fields: sample.fields, tags: sample.tags };

    if (kind === "new") {
      await createNote(db, { ...note, now: new Date(t - (1 + (i % 3)) * DAY - 2 * HOUR) });
      continue;
    }

    // A Note has at most two Cards; plan both, then use as many as it got.
    const plans = [0, 1].map(() => {
      const plan = planReviews(scheduler, 3 + Math.floor(next() * 5), next);
      const last = plan.reviews[plan.reviews.length - 1].at;
      const target = kind === "due" ? t - (1 + next() * 8) * HOUR : t + (1 + Math.floor(next() * 6)) * DAY;
      let shift = Math.floor((target - plan.due) / DAY) * DAY;
      // A Card Due later still needs its last Review in the past.
      while (last + shift > t - HOUR) shift -= DAY;
      return plan.reviews.map((r) => ({ ...r, at: r.at + shift }));
    });
    const firstReview = Math.min(...plans.map((p) => p[0].at));
    const { cards } = await createNote(db, { ...note, now: new Date(firstReview - 10 * MINUTE) });
    for (const [k, card] of cards.entries()) {
      for (const review of plans[k]) {
        await recordReview(db, {
          userId: user.id,
          now: new Date(review.at),
          cardId: card.id,
          rating: review.rating,
          durationMs: review.durationMs,
          scheduler,
        });
      }
    }
  }
  return user;
}
