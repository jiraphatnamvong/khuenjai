import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import { cards, decks, notes, noteTags, tags } from "@/db/schema";
import {
  buildFullNames,
  cardOrdsFor,
  compareDeckNames,
  fieldText,
  firstField,
  missingFields,
  newCardSchedule,
  normalizeNoteFields,
  normalizeTagNames,
  NOTE_TYPES,
  sanitizeNoteFields,
  type CardState,
  type FieldName,
  type NoteFields,
  type NoteType,
  type OtherSense,
  wantsProduction,
} from "@/lib/core";

export class NotFoundError extends Error {}

/** A Note can't be saved: these fields are still empty. */
export class MissingFieldsError extends Error {
  constructor(readonly fields: FieldName[]) {
    super(`Missing fields: ${fields.join(", ")}`);
  }
}

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Cleans and checks a Note's fields for saving: only its Note Type's fields,
 * sanitized, required ones filled. Also returns the first field's plain text.
 */
export function prepareFields(noteType: NoteType, fields: NoteFields): { fields: NoteFields; firstFieldText: string } {
  const clean = sanitizeNoteFields(normalizeNoteFields(noteType, fields));
  const missing = missingFields(noteType, clean);
  if (missing.length > 0) throw new MissingFieldsError(missing);
  return { fields: clean, firstFieldText: fieldText(clean[firstField(noteType)]) };
}

async function assertDeck(tx: Tx, userId: string, deckId: string) {
  const [deck] = await tx
    .select({ id: decks.id })
    .from(decks)
    .where(and(eq(decks.id, deckId), eq(decks.userId, userId)));
  if (!deck) throw new NotFoundError("Deck not found.");
}

/** Replaces a Note's Tags, creating Tags the User doesn't have yet (matched without regard to case). */
async function setNoteTags(tx: Tx, userId: string, noteId: string, names: readonly string[]) {
  await tx.delete(noteTags).where(eq(noteTags.noteId, noteId));
  const wanted = normalizeTagNames(names);
  if (wanted.length === 0) return;

  const existing = await tx
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(sql`lower(${tags.name})`, wanted.map((n) => n.toLocaleLowerCase()))));
  const byKey = new Map(existing.map((t) => [t.name.toLocaleLowerCase(), t.id]));

  const tagIds: string[] = [];
  for (const name of wanted) {
    let id = byKey.get(name.toLocaleLowerCase());
    if (!id) {
      [{ id }] = await tx
        .insert(tags)
        .values({ userId, name })
        .onConflictDoUpdate({ target: [tags.userId, tags.name], set: { name } })
        .returning({ id: tags.id });
    }
    tagIds.push(id);
  }
  await tx
    .insert(noteTags)
    .values(tagIds.map((tagId) => ({ noteId, tagId })))
    .onConflictDoNothing();
}

/**
 * Creates a Note and, in the same transaction, the Cards its Note Type
 * generates (its Siblings) and its Tags. Field HTML is cleaned before it is saved.
 */
export async function createNote(
  db: Db,
  {
    userId,
    deckId,
    noteType,
    fields,
    tags: tagNames = [],
    now = new Date(),
  }: { userId: string; deckId: string; noteType: NoteType; fields: NoteFields; tags?: readonly string[]; now?: Date }
) {
  const { fields: clean, firstFieldText } = prepareFields(noteType, fields);
  return db.transaction(async (tx) => {
    await assertDeck(tx, userId, deckId);

    const [note] = await tx
      .insert(notes)
      .values({ userId, deckId, noteType, fields: clean, firstFieldText, createdAt: now, updatedAt: now })
      .returning();

    const schedule = newCardSchedule(now);
    const siblings = await tx
      .insert(cards)
      .values(cardOrdsFor(noteType, clean).map((ord) => ({ ...schedule, userId, noteId: note.id, ord, createdAt: now })))
      .returning();

    await setNoteTags(tx, userId, note.id, tagNames);
    return { note, cards: siblings };
  });
}

/**
 * Saves an edited Note: its fields, Deck and Tags, and bumps its version.
 * Leaving `fields`, `deckId` or `tags` out keeps them as they are. The Note
 * Type stays the same (Anki changes it with a separate tool). Existing Cards
 * keep their schedules. For Vocabulary, ticking Production adds that Card as
 * New, and unticking it deletes that Card and its Review Log, but only when
 * `allowCardRemoval` (hand edits); otherwise Production stays ticked (ADR 0006:
 * the Assistant never deletes a Card silently).
 */
export async function updateNote(
  db: Db,
  {
    userId,
    noteId,
    deckId,
    fields,
    tags: tagNames,
    allowCardRemoval = true,
    now = new Date(),
  }: {
    userId: string;
    noteId: string;
    deckId?: string;
    fields?: NoteFields;
    tags?: readonly string[];
    allowCardRemoval?: boolean;
    now?: Date;
  }
) {
  return db.transaction(async (tx) => {
    const [note] = await tx
      .select()
      .from(notes)
      .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
      .for("update");
    if (!note) throw new NotFoundError("Note not found.");
    if (deckId !== undefined && deckId !== note.deckId) await assertDeck(tx, userId, deckId);

    let wantedFields = fields ?? note.fields;
    if (!allowCardRemoval && note.noteType === "vocabulary" && wantsProduction(note.fields) && !wantsProduction(wantedFields)) {
      wantedFields = { ...wantedFields, add_production: note.fields.add_production };
    }
    const { fields: clean, firstFieldText } =
      fields === undefined ? { fields: note.fields, firstFieldText: note.firstFieldText } : prepareFields(note.noteType, wantedFields);
    const [saved] = await tx
      .update(notes)
      .set({ deckId: deckId ?? note.deckId, fields: clean, firstFieldText, updatedAt: now, version: sql`${notes.version} + 1` })
      .where(eq(notes.id, noteId))
      .returning();

    const wanted = new Set<number>(cardOrdsFor(note.noteType, clean));
    const have = await tx.select({ id: cards.id, ord: cards.ord }).from(cards).where(eq(cards.noteId, noteId));
    const extra = allowCardRemoval ? have.filter((c) => !wanted.has(c.ord)).map((c) => c.id) : [];
    if (extra.length > 0) await tx.delete(cards).where(inArray(cards.id, extra));
    const missing = [...wanted].filter((ord) => !have.some((c) => c.ord === ord));
    if (missing.length > 0) {
      const schedule = newCardSchedule(now);
      // Two saves at once may both add the Production Card; the unique (note, ord) keeps one.
      await tx
        .insert(cards)
        .values(missing.map((ord) => ({ ...schedule, userId, noteId, ord, createdAt: now })))
        .onConflictDoNothing();
    }

    if (tagNames !== undefined) await setNoteTags(tx, userId, noteId, tagNames);
    return { note: saved, removedCards: extra.length, addedCards: missing.length };
  });
}

/** Deletes a Note with its Cards and their Review Log. */
export async function deleteNote(db: Db, { userId, noteId }: { userId: string; noteId: string }) {
  const deleted = await db
    .delete(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
    .returning({ id: notes.id });
  if (deleted.length === 0) throw new NotFoundError("Note not found.");
}

export type NoteForEdit = {
  id: string;
  noteType: NoteType;
  fields: NoteFields;
  deckId: string;
  deckName: string;
  tags: string[];
  cards: { id: string; ord: number; state: CardState; due: Date; reps: number; suspended: boolean }[];
};

/** One Note with everything the editor shows: full Deck name, Tags and each Card's status. */
export async function getNoteForEdit(db: Db, { userId, noteId }: { userId: string; noteId: string }): Promise<NoteForEdit> {
  const [note] = await db
    .select()
    .from(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)));
  if (!note) throw new NotFoundError("Note not found.");

  const [deckRows, tagRows, cardRows] = await Promise.all([
    db.select({ id: decks.id, parentId: decks.parentId, name: decks.name }).from(decks).where(eq(decks.userId, userId)),
    db
      .select({ name: tags.name })
      .from(noteTags)
      .innerJoin(tags, eq(tags.id, noteTags.tagId))
      .where(eq(noteTags.noteId, noteId)),
    db
      .select({
        id: cards.id,
        ord: cards.ord,
        state: cards.state,
        due: cards.due,
        reps: cards.reps,
        suspended: cards.suspended,
      })
      .from(cards)
      .where(eq(cards.noteId, noteId))
      .orderBy(cards.ord),
  ]);

  return {
    id: note.id,
    noteType: note.noteType,
    fields: note.fields,
    deckId: note.deckId,
    deckName: buildFullNames(deckRows).get(note.deckId) ?? "",
    tags: tagRows.map((t) => t.name).sort((a, b) => a.localeCompare(b)),
    cards: cardRows.map((c) => ({ ...c, state: c.state as CardState })),
  };
}

/**
 * The User's other Notes whose first field has the same text, ignoring tags,
 * spaces and case, as Anki's duplicate check. Only Note Types with the same
 * first field are compared (Basic and Basic (and reversed card) share Front).
 * Compares the stored plain text (`first_field_text`), so "rock &amp; roll"
 * and line breaks match as typed.
 */
export async function findDuplicates(
  db: Db,
  {
    userId,
    noteType,
    firstFieldHtml,
    excludeNoteId,
  }: { userId: string; noteType: NoteType; firstFieldHtml: string; excludeNoteId?: string }
): Promise<{ id: string; deckId: string; deckName: string; sense: OtherSense | null }[]> {
  const text = fieldText(firstFieldHtml).toLocaleLowerCase();
  if (text === "") return [];
  const key = firstField(noteType);
  const sameKeyTypes = NOTE_TYPES.filter((t) => firstField(t) === key);

  const matches = await db
    .select({ id: notes.id, deckId: notes.deckId, noteType: notes.noteType, fields: notes.fields })
    .from(notes)
    .where(
      and(
        eq(notes.userId, userId),
        inArray(notes.noteType, sameKeyTypes),
        excludeNoteId ? ne(notes.id, excludeNoteId) : undefined,
        sql`lower(${notes.firstFieldText}) = lower(${text})`
      )
    )
    .orderBy(asc(notes.createdAt), asc(notes.id));
  if (matches.length === 0) return [];

  const deckRows = await db
    .select({ id: decks.id, parentId: decks.parentId, name: decks.name })
    .from(decks)
    .where(eq(decks.userId, userId));
  const names = buildFullNames(deckRows);
  return matches.map((m) => ({
    id: m.id,
    deckId: m.deckId,
    deckName: names.get(m.deckId) ?? "",
    // Vocabulary Notes with the same Word are Senses of one word.
    sense: m.noteType === "vocabulary" ? toOtherSense(m.fields) : null,
  }));
}

function toOtherSense(fields: NoteFields): OtherSense {
  const { meaning_th, meaning, part_of_speech, pronunciation } = fields;
  return { meaning_th, meaning, part_of_speech, pronunciation };
}

/**
 * The other Senses of each given Note's word: the User's other Vocabulary
 * Notes with the same Word, ignoring case, in any Deck, oldest first. Notes
 * that aren't Vocabulary, or whose word has one Sense, are left out.
 */
export async function findOtherSenses(
  db: Db,
  { userId, noteIds }: { userId: string; noteIds: string[] }
): Promise<Map<string, OtherSense[]>> {
  const result = new Map<string, OtherSense[]>();
  if (noteIds.length === 0) return result;

  const given = alias(notes, "given");
  const rows = await db
    .select({ id: notes.id, fields: notes.fields, word: sql<string>`lower(${notes.firstFieldText})` })
    .from(notes)
    .where(
      and(
        eq(notes.userId, userId),
        eq(notes.noteType, "vocabulary"),
        inArray(
          sql`lower(${notes.firstFieldText})`,
          db
            .select({ word: sql`lower(${given.firstFieldText})` })
            .from(given)
            .where(and(eq(given.userId, userId), eq(given.noteType, "vocabulary"), inArray(given.id, noteIds)))
        )
      )
    )
    .orderBy(asc(notes.createdAt), asc(notes.id));

  const byWord = new Map<string, typeof rows>();
  for (const row of rows) byWord.set(row.word, [...(byWord.get(row.word) ?? []), row]);
  const wanted = new Set(noteIds);
  for (const row of rows) {
    if (!wanted.has(row.id)) continue;
    const others = (byWord.get(row.word) ?? []).filter((r) => r.id !== row.id);
    if (others.length > 0) result.set(row.id, others.map((r) => toOtherSense(r.fields)));
  }
  return result;
}

/** Every Deck and Subdeck of the User by full name ("English::Adjectives"), sorted, with its Production option. */
export async function listDeckNames(
  db: Db,
  userId: string
): Promise<{ id: string; fullName: string; production: boolean }[]> {
  const rows = await db
    .select({ id: decks.id, parentId: decks.parentId, name: decks.name, production: decks.production })
    .from(decks)
    .where(eq(decks.userId, userId));
  const names = buildFullNames(rows);
  return rows
    .map((d) => ({ id: d.id, fullName: names.get(d.id) ?? d.name, production: d.production }))
    .sort((a, b) => compareDeckNames(a.fullName, b.fullName));
}

/** Every Tag name the User has, for suggestions while typing. */
export async function listTagNames(db: Db, userId: string): Promise<string[]> {
  const rows = await db.select({ name: tags.name }).from(tags).where(eq(tags.userId, userId));
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b));
}

/** A Note as a Card preview shows it: its type, fields and full Deck name. */
export type NoteCard = { id: string; noteType: NoteType; fields: NoteFields; deckName: string };

/**
 * The User's own Notes among these ids, for Card previews (the Assistant's
 * Cards pane). Ids that are gone (deleted, or undone creations) are simply missing.
 */
export async function getNoteCards(
  db: Db,
  { userId, noteIds }: { userId: string; noteIds: readonly string[] }
): Promise<NoteCard[]> {
  if (noteIds.length === 0) return [];
  const [rows, deckRows] = await Promise.all([
    db
      .select({ id: notes.id, noteType: notes.noteType, fields: notes.fields, deckId: notes.deckId })
      .from(notes)
      .where(and(eq(notes.userId, userId), inArray(notes.id, [...noteIds]))),
    db.select({ id: decks.id, parentId: decks.parentId, name: decks.name }).from(decks).where(eq(decks.userId, userId)),
  ]);
  const names = buildFullNames(deckRows);
  return rows.map((r) => ({ id: r.id, noteType: r.noteType, fields: r.fields, deckName: names.get(r.deckId) ?? "" }));
}
