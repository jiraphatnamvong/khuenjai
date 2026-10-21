import { and, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { cards, decks, notes, reviewLogs } from "@/db/schema";
import {
  buildDeckTree,
  countDoneToday,
  countStudyCards,
  deckAndSubdeckIds,
  joinDeckName,
  parseDeckName,
  newCardSchedule,
  studyDay,
  wantsProduction,
  ADD_PRODUCTION,
  CardState,
  DECK_NAME_SEPARATOR,
  type DeckTreeNode,
  type StudyCounts,
} from "@/lib/core";
import { NotFoundError } from "./notes";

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
  return (await ensureDeckPath(db, userId, fullName)).deck;
}

/** A Deck with its full name as stored ("English::Adjectives"). */
export type NamedDeck = { deck: DeckRow; fullName: string };

/**
 * createDeckPath that also returns the Deck's full name as stored and the
 * Decks it created, top-level first (the Assistant records them for Undo).
 */
export async function ensureDeckPath(
  db: Db,
  userId: string,
  fullName: string
): Promise<NamedDeck & { created: NamedDeck[] }> {
  return ensureParts(db, userId, parseDeckName(fullName));
}

async function ensureParts(
  db: Db,
  userId: string,
  parts: readonly string[]
): Promise<NamedDeck & { created: NamedDeck[] }> {
  const created: NamedDeck[] = [];
  const path: string[] = [];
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
    const found = await find();
    if (found) {
      parent = found;
    } else {
      // Two saves at once may both try to create the same Deck: the loser reuses the winner's.
      const [inserted] = await db
        .insert(decks)
        .values({ userId, parentId: parent?.id ?? null, name })
        .onConflictDoNothing()
        .returning();
      parent = inserted ?? (await find());
      if (inserted) created.push({ deck: inserted, fullName: [...path, inserted.name].join(DECK_NAME_SEPARATOR) });
    }
    if (!parent) break;
    path.push(parent.name);
  }
  if (!parent) throw new Error("A Deck name needs at least one part.");
  return { deck: parent, fullName: path.join(DECK_NAME_SEPARATOR), created };
}

/** Another Deck already has this name under the same parent. */
export class DeckConflictError extends Error {
  constructor(
    readonly reason: "taken" | "into_itself",
    message: string
  ) {
    super(message);
  }
}

/**
 * Renames a Deck to a new full name, which may also move it under another
 * parent (missing parents are created) or to the top level. Its Subdecks and
 * Notes go with it. Bumps the Deck's version. Refuses a name another Deck
 * already has there (ignoring case) and a move into its own Subdeck.
 */
export async function renameDeck(
  db: Db,
  { userId, deckId, fullName, now = new Date() }: { userId: string; deckId: string; fullName: string; now?: Date }
): Promise<NamedDeck & { created: NamedDeck[] }> {
  const parts = parseDeckName(fullName);
  return db.transaction(async (tx) => {
    const all = await tx.select().from(decks).where(eq(decks.userId, userId));
    const deck = all.find((d) => d.id === deckId);
    if (!deck) throw new NotFoundError("Deck not found.");

    const name = parts[parts.length - 1];
    const parentParts = parts.slice(0, -1);
    const inside = new Set(deckAndSubdeckIds(all, deckId));
    // Walk the parent path first, so a move into its own Subdeck is refused before anything is created.
    let parentId: string | null = null;
    for (const part of parentParts) {
      const next = all.find(
        (d) => d.parentId === parentId && d.name.toLocaleLowerCase() === part.toLocaleLowerCase()
      );
      if (!next) break;
      if (inside.has(next.id)) throw new DeckConflictError("into_itself", "A Deck can't move into itself or its own Subdecks.");
      parentId = next.id;
    }

    const created: NamedDeck[] = [];
    let parent: NamedDeck | null = null;
    if (parentParts.length > 0) {
      const ensured = await ensureParts(tx, userId, parentParts);
      parent = ensured;
      created.push(...ensured.created);
    }
    const newParentId = parent?.deck.id ?? null;

    const [taken] = await tx
      .select({ id: decks.id })
      .from(decks)
      .where(
        and(
          eq(decks.userId, userId),
          newParentId ? eq(decks.parentId, newParentId) : isNull(decks.parentId),
          sql`lower(${decks.name}) = lower(${name})`,
          ne(decks.id, deckId)
        )
      )
      .limit(1);
    if (taken) {
      throw new DeckConflictError("taken", `A Deck named "${joinDeckName([...parentParts, name])}" already exists there.`);
    }

    const [saved] = await tx
      .update(decks)
      .set({ name, parentId: newParentId, updatedAt: now, version: sql`${decks.version} + 1` })
      .where(eq(decks.id, deckId))
      .returning();
    return { deck: saved, fullName: parent ? `${parent.fullName}${DECK_NAME_SEPARATOR}${name}` : name, created };
  });
}

/** Deletes a Deck with its Subdecks and all their Notes, Cards and Review Log. */
export async function deleteDeck(db: Db, { userId, deckId }: { userId: string; deckId: string }): Promise<void> {
  const deleted = await db
    .delete(decks)
    .where(and(eq(decks.id, deckId), eq(decks.userId, userId)))
    .returning({ id: decks.id });
  if (deleted.length === 0) throw new NotFoundError("Deck not found.");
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

/** The most a daily limit can be (Anki allows up to 9999). */
export const MAX_DAILY_LIMIT = 9999;

/**
 * Sets a Deck's Options: the daily limits (New Cards and Reviews per day,
 * applied when that Deck is studied with its Subdecks, as in Anki) and
 * Production. A change of Production also reaches the Vocabulary Notes already
 * in this Deck (not its Subdecks, which have their own Options): off unticks
 * it and deletes their Production Cards with their Review Log, on ticks it and
 * adds them as New. The limits aren't a content change, so the Deck's version
 * stays (ADR 0006 compares content only); each changed Note's version goes up.
 */
export async function setDeckOptions(
  db: Db,
  {
    userId,
    deckId,
    newPerDay,
    reviewsPerDay,
    production,
    now = new Date(),
  }: { userId: string; deckId: string; newPerDay: number; reviewsPerDay: number; production: boolean; now?: Date }
): Promise<{ addedCards: number; removedCards: number }> {
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_DAILY_LIMIT;
  if (!ok(newPerDay) || !ok(reviewsPerDay)) throw new RangeError("A daily limit is a whole number from 0 to 9999.");
  return db.transaction(async (tx) => {
    const [deck] = await tx
      .select({ production: decks.production })
      .from(decks)
      .where(and(eq(decks.id, deckId), eq(decks.userId, userId)))
      .for("update");
    if (!deck) throw new NotFoundError("Deck not found.");
    await tx.update(decks).set({ newPerDay, reviewsPerDay, production }).where(eq(decks.id, deckId));
    if (deck.production === production) return { addedCards: 0, removedCards: 0 };

    const vocabulary = await tx
      .select({ id: notes.id, fields: notes.fields })
      .from(notes)
      .where(and(eq(notes.userId, userId), eq(notes.deckId, deckId), eq(notes.noteType, "vocabulary")))
      .for("update");
    const ids = vocabulary.filter((n) => wantsProduction(n.fields) !== production).map((n) => n.id);
    if (ids.length === 0) return { addedCards: 0, removedCards: 0 };
    const tick = JSON.stringify({ add_production: production ? ADD_PRODUCTION : "" });
    await tx
      .update(notes)
      .set({ fields: sql`${notes.fields} || ${tick}::jsonb`, updatedAt: now, version: sql`${notes.version} + 1` })
      .where(inArray(notes.id, ids));
    if (!production) {
      const removed = await tx
        .delete(cards)
        .where(and(inArray(cards.noteId, ids), eq(cards.ord, 1)))
        .returning({ id: cards.id });
      return { addedCards: 0, removedCards: removed.length };
    }
    const schedule = newCardSchedule(now);
    const added = await tx
      .insert(cards)
      .values(ids.map((noteId) => ({ ...schedule, userId, noteId, ord: 1, createdAt: now })))
      .onConflictDoNothing()
      .returning({ id: cards.id });
    return { addedCards: added.length, removedCards: 0 };
  });
}
