import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { cards, decks, notes } from "@/db/schema";
import { cardOrdsFor, newCardSchedule, sanitizeNoteFields, type NoteFields, type NoteType } from "@/lib/core";

export class NotFoundError extends Error {}

/**
 * Creates a Note and, in the same transaction, the Cards its Note Type
 * generates (its Siblings). Field HTML is cleaned before it is saved.
 */
export async function createNote(
  db: Db,
  {
    userId,
    deckId,
    noteType,
    fields,
    now = new Date(),
  }: { userId: string; deckId: string; noteType: NoteType; fields: NoteFields; now?: Date }
) {
  return db.transaction(async (tx) => {
    const [deck] = await tx
      .select({ id: decks.id })
      .from(decks)
      .where(and(eq(decks.id, deckId), eq(decks.userId, userId)));
    if (!deck) throw new NotFoundError("Deck not found.");

    const [note] = await tx
      .insert(notes)
      .values({ userId, deckId, noteType, fields: sanitizeNoteFields(fields), createdAt: now, updatedAt: now })
      .returning();

    const schedule = newCardSchedule(now);
    const siblings = await tx
      .insert(cards)
      .values(cardOrdsFor(noteType).map((ord) => ({ ...schedule, userId, noteId: note.id, ord, createdAt: now })))
      .returning();

    return { note, cards: siblings };
  });
}
