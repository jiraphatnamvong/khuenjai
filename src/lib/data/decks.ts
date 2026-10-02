import { and, eq, gte, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { cards, decks, notes, reviewLogs } from "@/db/schema";
import {
  buildDeckTree,
  countDoneToday,
  countStudyCards,
  deckAndSubdeckIds,
  parseDeckName,
  studyDay,
  CardState,
  type DeckTreeNode,
  type StudyCounts,
} from "@/lib/core";

type DeckRow = typeof decks.$inferSelect;

/**
 * A Deck with what Home shows: today's counts (after its daily limits), how
 * many Cards it has in all (so an empty Deck isn't shown as done), and how
 * many review Cards fall Due in tomorrow's study day. All include Subdecks.
 */
export type DeckWithCounts = DeckRow & { counts: StudyCounts; cardTotal: number; dueTomorrow: number };

/**
 * Finds or creates every Deck along an Anki-style path ("Japanese::N5::Verbs")
 * for one User and returns the last one. Existing Decks are reused, so this
 * is also how a Note is filed into a Subdeck that doesn't exist yet. Names
 * match without regard to case, as in Anki ("english::verbs" finds "English").
 * Pass a transaction to create the Decks together with what goes into them.
 */
export async function createDeckPath(db: Db, userId: string, fullName: string): Promise<DeckRow> {
  const parts = parseDeckName(fullName);
  let parent: DeckRow | undefined;
  for (const name of parts) {
    const parentMatch = parent ? eq(decks.parentId, parent.id) : isNull(decks.parentId);
    const find = async () =>
      (
        await db
          .select()
          .from(decks)
          .where(and(eq(decks.userId, userId), parentMatch, sql`lower(${decks.name}) = lower(${name})`))
          .limit(1)
      )[0];
    // Two saves at once may both try to create the same Deck: the loser reuses the winner's.
    parent =
      (await find()) ??
      (await db.insert(decks).values({ userId, parentId: parent?.id ?? null, name }).onConflictDoNothing().returning())[0] ??
      (await find());
  }
  if (!parent) throw new Error("A Deck name needs at least one part.");
  return parent;
}

/**
 * The User's Deck tree for Home, each Deck carrying the counts Anki shows:
 * New, Learning and Due Cards of the Deck and all its Subdecks, after that
 * Deck's own daily limits and what was already studied today.
 */
export async function getDeckTree(
  db: Db,
  { userId, timeZone, now }: { userId: string; timeZone: string; now: Date }
): Promise<DeckTreeNode<DeckWithCounts>[]> {
  const day = studyDay(now, timeZone);

  const [deckRows, cardRows, logRows] = await Promise.all([
    db.select().from(decks).where(eq(decks.userId, userId)),
    db
      .select({
        id: cards.id,
        noteId: cards.noteId,
        ord: cards.ord,
        state: cards.state,
        due: cards.due,
        suspended: cards.suspended,
        deckId: notes.deckId,
      })
      .from(cards)
      .innerJoin(notes, eq(notes.id, cards.noteId))
      .where(eq(cards.userId, userId)),
    db
      .select({ state: reviewLogs.state, reviewedAt: reviewLogs.reviewedAt, deckId: notes.deckId })
      .from(reviewLogs)
      .innerJoin(cards, eq(cards.id, reviewLogs.cardId))
      .innerJoin(notes, eq(notes.id, cards.noteId))
      .where(and(eq(reviewLogs.userId, userId), gte(reviewLogs.reviewedAt, day.start))),
  ]);

  const tomorrow = studyDay(day.end, timeZone);
  const withCounts: DeckWithCounts[] = deckRows.map((deck) => {
    const inTree = new Set(deckAndSubdeckIds(deckRows, deck.id));
    const deckCards = cardRows.filter((c) => inTree.has(c.deckId));
    return {
      ...deck,
      cardTotal: deckCards.length,
      dueTomorrow: deckCards.filter(
        (c) => !c.suspended && c.state !== CardState.New && c.due >= tomorrow.start && c.due < tomorrow.end
      ).length,
      counts: countStudyCards({
        cards: cardRows
          .filter((c) => inTree.has(c.deckId))
          .map((c) => ({ ...c, state: c.state as CardState })),
        limits: { newPerDay: deck.newPerDay, reviewsPerDay: deck.reviewsPerDay },
        doneToday: countDoneToday(
          logRows.filter((l) => inTree.has(l.deckId)).map((l) => ({ ...l, state: l.state as CardState })),
          day
        ),
        now,
        timeZone,
      }),
    };
  });

  return buildDeckTree(withCounts);
}
