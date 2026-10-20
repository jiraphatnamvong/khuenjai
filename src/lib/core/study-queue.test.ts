import { describe, expect, it } from "vitest";
import { CardState } from "./scheduler";
import { studyDay } from "./study-day";
import {
  buildStudyQueue,
  countDoneToday,
  countStudyCards,
  spreadSiblings,
  type QueueCard,
} from "./study-queue";

// 10:00 in Bangkok; this study day ends at 04:00 on 1 October (2026-09-30T21:00Z).
const now = new Date("2026-09-30T10:00:00+07:00");

function card(
  id: string,
  state: CardState,
  due: string,
  extra: Partial<Pick<QueueCard, "noteId" | "ord" | "suspended">> = {},
): QueueCard {
  return { id, noteId: extra.noteId ?? `note-${id}`, ord: extra.ord ?? 0, state, due: new Date(due), suspended: extra.suspended ?? false };
}

const ids = (cards: readonly QueueCard[]) => cards.map((c) => c.id);
const sortedIds = (cards: readonly QueueCard[]) => ids(cards).sort();

describe("buildStudyQueue", () => {
  it("shows Due learning Cards first, then Due reviews mixed with New Cards", () => {
    const cards = [
      card("new1", CardState.New, "2026-09-01T00:00:00Z"),
      card("rev1", CardState.Review, "2026-09-29T00:00:00Z"),
      card("learn1", CardState.Learning, "2026-09-30T09:55:00+07:00"),
      card("relearn1", CardState.Relearning, "2026-09-30T09:50:00+07:00"),
    ];
    const queue = ids(buildStudyQueue({ cards, now }));
    expect(queue.slice(0, 2)).toEqual(["relearn1", "learn1"]);
    expect(queue.slice(2).sort()).toEqual(["new1", "rev1"]);
  });

  it("shows reviews and New Cards in a random order that stays the same all study day", () => {
    const cards = [
      ...Array.from({ length: 10 }, (_, i) =>
        card(`n${i}`, CardState.New, new Date(Date.UTC(2026, 8, 1, 0, i)).toISOString()),
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        card(`r${i}`, CardState.Review, new Date(Date.UTC(2026, 8, 20, 0, i)).toISOString()),
      ),
    ];
    const queue = ids(buildStudyQueue({ cards, now }));
    expect([...queue].sort()).toEqual(ids(cards).sort());
    expect(queue).not.toEqual(ids(cards));
    expect(queue.slice(0, 10).some((id) => id.startsWith("r"))).toBe(true);

    const laterToday = new Date("2026-09-30T22:00:00+07:00");
    expect(ids(buildStudyQueue({ cards, now: laterToday }))).toEqual(queue);
    const tomorrow = new Date("2026-10-01T10:00:00+07:00");
    expect(ids(buildStudyQueue({ cards, now: tomorrow }))).not.toEqual(queue);
  });

  it("never shows suspended Cards", () => {
    const cards = [
      card("a", CardState.Review, "2026-09-29T00:00:00Z", { suspended: true }),
      card("b", CardState.New, "2026-09-29T00:00:00Z", { suspended: true }),
      card("c", CardState.Learning, "2026-09-30T09:00:00+07:00", { suspended: true }),
      card("d", CardState.Review, "2026-09-29T00:00:00Z"),
    ];
    expect(ids(buildStudyQueue({ cards, now }))).toEqual(["d"]);
  });

  it("a review Card is Due for the whole study day it falls in (until 04:00 next morning)", () => {
    const cards = [
      card("tonight", CardState.Review, "2026-09-30T23:00:00+07:00"),
      card("before4am", CardState.Review, "2026-10-01T03:59:00+07:00"),
      card("after4am", CardState.Review, "2026-10-01T04:00:00+07:00"),
    ];
    expect(sortedIds(buildStudyQueue({ cards, now }))).toEqual(["before4am", "tonight"]);
  });

  it("uses the User's time zone for the study day", () => {
    // Due 09:00 on 1 Oct in Bangkok, which is 16:00 on 30 Sep in Honolulu.
    const cards = [card("r", CardState.Review, "2026-10-01T02:00:00Z")];
    const sameMoment = new Date("2026-09-30T20:30:00Z"); // 03:30 Bangkok, 10:30 Honolulu
    expect(ids(buildStudyQueue({ cards, now: sameMoment, timeZone: "Asia/Bangkok" }))).toEqual([]);
    expect(ids(buildStudyQueue({ cards, now: sameMoment, timeZone: "Pacific/Honolulu" }))).toEqual(["r"]);
  });

  it("holds back learning Cards not yet Due, but shows those within the learn-ahead limit last", () => {
    const cards = [
      card("soon", CardState.Learning, "2026-09-30T10:10:00+07:00"),
      card("later", CardState.Learning, "2026-09-30T10:30:00+07:00"),
      card("rev", CardState.Review, "2026-09-29T00:00:00Z"),
    ];
    expect(ids(buildStudyQueue({ cards, now }))).toEqual(["rev", "soon"]);
    expect(ids(buildStudyQueue({ cards, now, learnAheadMinutes: 0 }))).toEqual(["rev"]);
  });

  it("applies the review limit, oldest overdue first", () => {
    const cards = [
      card("r3", CardState.Review, "2026-09-29T00:00:00Z"),
      card("r1", CardState.Review, "2026-09-27T00:00:00Z"),
      card("r2", CardState.Review, "2026-09-28T00:00:00Z"),
    ];
    const queue = buildStudyQueue({
      cards,
      now,
      limits: { newPerDay: 20, reviewsPerDay: 3 },
      doneToday: { newCards: 0, reviews: 1 },
    });
    expect(sortedIds(queue)).toEqual(["r1", "r2"]);
  });

  it("applies the new limit in the order Cards were added (default 20 per day)", () => {
    const cards = Array.from({ length: 25 }, (_, i) =>
      card(`n${String(i).padStart(2, "0")}`, CardState.New, new Date(Date.UTC(2026, 8, 1, 0, i)).toISOString()),
    );
    const queue = buildStudyQueue({ cards, now });
    expect(sortedIds(queue)).toEqual(ids(cards.slice(0, 20)));
    expect(buildStudyQueue({ cards, now, doneToday: { newCards: 18, reviews: 0 } })).toHaveLength(2);
    expect(buildStudyQueue({ cards, now, doneToday: { newCards: 30, reviews: 0 } })).toHaveLength(0);
  });

  it("does not limit learning Cards", () => {
    const cards = [card("l", CardState.Learning, "2026-09-30T09:00:00+07:00")];
    const limits = { newPerDay: 0, reviewsPerDay: 0 };
    expect(ids(buildStudyQueue({ cards, now, limits }))).toEqual(["l"]);
  });

  it("keeps Siblings apart when another Note's Card is available", () => {
    const added = "2026-09-01T00:00:00Z";
    const cards = [
      card("b1", CardState.New, added, { noteId: "B", ord: 1 }),
      card("a1", CardState.New, added, { noteId: "A", ord: 1 }),
      card("a0", CardState.New, added, { noteId: "A", ord: 0 }),
      card("b0", CardState.New, added, { noteId: "B", ord: 0 }),
    ];
    const queue = buildStudyQueue({ cards, now });
    expect(sortedIds(queue)).toEqual(["a0", "a1", "b0", "b1"]);
    for (let i = 1; i < queue.length; i++) expect(queue[i].noteId).not.toBe(queue[i - 1].noteId);
  });
});

describe("spreadSiblings", () => {
  it("leaves Siblings together when nothing else is left", () => {
    const queue = [{ id: "x", noteId: "A" }, { id: "y", noteId: "A" }];
    expect(spreadSiblings(queue)).toEqual(queue);
  });

  it("swaps a Sibling with the next Card from another Note", () => {
    const queue = ["A", "A", "A", "B", "C"].map((noteId, i) => ({ id: String(i), noteId }));
    expect(spreadSiblings(queue).map((c) => c.noteId)).toEqual(["A", "B", "A", "C", "A"]);
  });
});

describe("countStudyCards", () => {
  const cards = [
    ...Array.from({ length: 30 }, (_, i) => card(`n${i}`, CardState.New, "2026-09-01T00:00:00Z")),
    ...Array.from({ length: 5 }, (_, i) => card(`r${i}`, CardState.Review, "2026-09-29T00:00:00Z")),
    card("rs", CardState.Review, "2026-09-29T00:00:00Z", { suspended: true }),
    card("rFuture", CardState.Review, "2026-10-05T00:00:00Z"),
    card("l1", CardState.Learning, "2026-09-30T09:59:00+07:00"),
    card("l2", CardState.Relearning, "2026-09-30T10:15:00+07:00"),
    card("l3", CardState.Learning, "2026-09-30T12:00:00+07:00"),
  ];

  it("counts what the Study Session would show, after limits", () => {
    const input = { cards, now, limits: { newPerDay: 20, reviewsPerDay: 3 }, doneToday: { newCards: 5, reviews: 0 } };
    const counts = countStudyCards(input);
    expect(counts).toEqual({ new: 15, learning: 2, due: 3 });
    expect(buildStudyQueue(input)).toHaveLength(counts.new + counts.learning + counts.due);
  });
});

describe("countDoneToday", () => {
  it("counts New and Review log entries inside the study day only", () => {
    const day = studyDay(now, "Asia/Bangkok");
    const log = (state: CardState, reviewedAt: string) => ({ state, reviewedAt: new Date(reviewedAt) });
    const logs = [
      log(CardState.New, "2026-09-30T05:00:00+07:00"),
      log(CardState.Learning, "2026-09-30T05:01:00+07:00"),
      log(CardState.Review, "2026-09-30T06:00:00+07:00"),
      log(CardState.Relearning, "2026-09-30T06:10:00+07:00"),
      log(CardState.Review, "2026-09-30T03:59:00+07:00"), // yesterday's study day
      log(CardState.New, "2026-10-01T04:00:00+07:00"), // tomorrow's study day
    ];
    expect(countDoneToday(logs, day)).toEqual({ newCards: 1, reviews: 1 });
  });
});
