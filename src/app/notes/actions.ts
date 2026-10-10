"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import {
  DeckNameError,
  MAX_MEDIA_BYTES,
  NOTE_TYPES,
  cardOrdsFor,
  fieldText,
  firstField,
  missingFields,
  normalizeNoteFields,
  sanitizeNoteFields,
  type FieldName,
  type NoteFields,
  type OtherSense,
} from "@/lib/core";
import { createDeckPath } from "@/lib/data/decks";
import { MediaError, saveMedia } from "@/lib/data/media";
import { supabaseMediaStore } from "@/lib/media/storage";
import {
  MissingFieldsError,
  NotFoundError,
  createNote,
  deleteNote,
  findDuplicates,
  updateNote,
} from "@/lib/data/notes";

// Every action checks the User itself and never redirects: a lapsed session returns
// "signed-out" so the Note being typed stays on screen.
const fields = z.record(z.string(), z.string().max(20_000));
const tags = z.array(z.string().max(100)).max(50);
const deckName = z.string().trim().min(1).max(500);
const id = z.uuid();

export type SaveResult =
  | { ok: true; noteId: string; label: string; cardCount: number }
  | { ok: false; error: "missing"; fields: FieldName[] }
  | { ok: false; error: "deck-invalid" | "not-found" | "failed" | "signed-out" };

function failure(error: unknown): SaveResult {
  if (error instanceof MissingFieldsError) return { ok: false, error: "missing", fields: error.fields };
  if (error instanceof DeckNameError) return { ok: false, error: "deck-invalid" };
  if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
  console.error(error);
  return { ok: false, error: "failed" };
}

const addInput = z.object({ deckName: z.string().max(500), noteType: z.enum(NOTE_TYPES), fields, tags });

/** Adds a Note, creating its Deck path ("English::Adjectives") if needed. */
export async function addNoteAction(input: z.input<typeof addInput>): Promise<SaveResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signed-out" };
  const parsed = addInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "failed" };
  const { noteType, tags: tagNames } = parsed.data;
  const noteFields = parsed.data.fields as NoteFields;

  // Check the fields before creating a Deck, so a refused Note leaves nothing behind.
  const missing = missingFields(noteType, sanitizeNoteFields(normalizeNoteFields(noteType, noteFields)));
  if (missing.length > 0) return { ok: false, error: "missing", fields: missing };
  const name = deckName.safeParse(parsed.data.deckName);
  if (!name.success) return { ok: false, error: "deck-invalid" };

  try {
    // One transaction: a Note that fails to save leaves no new Deck behind.
    const { note, cards } = await getDb().transaction(async (tx) => {
      const deck = await createDeckPath(tx, user.id, name.data);
      return createNote(tx, { userId: user.id, deckId: deck.id, noteType, fields: noteFields, tags: tagNames });
    });
    revalidatePath("/");
    return { ok: true, noteId: note.id, label: fieldText(note.fields[firstField(noteType)]), cardCount: cards.length };
  } catch (error) {
    return failure(error);
  }
}

const saveInput = z.object({ noteId: id, deckName: z.string().max(500).optional(), fields, tags: tags.optional() });

/** Saves an edited Note. Leaving out deckName or tags keeps them as they are (the Study Session's edit panel). */
export async function saveNoteAction(input: z.input<typeof saveInput>): Promise<SaveResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signed-out" };
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "failed" };
  const name = parsed.data.deckName === undefined ? null : deckName.safeParse(parsed.data.deckName);
  if (name && !name.success) return { ok: false, error: "deck-invalid" };

  try {
    const { note } = await getDb().transaction(async (tx) => {
      const deck = name?.success ? await createDeckPath(tx, user.id, name.data) : null;
      return updateNote(tx, {
        userId: user.id,
        noteId: parsed.data.noteId,
        deckId: deck?.id,
        fields: parsed.data.fields as NoteFields,
        tags: parsed.data.tags,
      });
    });
    revalidatePath("/");
    return {
      ok: true,
      noteId: note.id,
      label: fieldText(note.fields[firstField(note.noteType)]),
      cardCount: cardOrdsFor(note.noteType, note.fields).length,
    };
  } catch (error) {
    return failure(error);
  }
}

/** Deletes a Note with its Cards and their Review Log. */
export async function deleteNoteAction(noteId: string): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false };
  const parsed = id.safeParse(noteId);
  if (!parsed.success) return { ok: false };
  try {
    await deleteNote(getDb(), { userId: user.id, noteId: parsed.data });
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    if (!(error instanceof NotFoundError)) console.error(error);
    return { ok: false };
  }
}

const duplicateInput = z.object({
  noteType: z.enum(NOTE_TYPES),
  firstFieldHtml: z.string().max(20_000),
  excludeNoteId: id.optional(),
});

/** The User's Notes with the same first field (Anki's duplicate check). A warning only. */
export async function checkDuplicatesAction(
  input: z.input<typeof duplicateInput>
): Promise<{ id: string; deckName: string; sense: OtherSense | null }[]> {
  // A background check: when the session has lapsed it finds nothing rather than
  // redirecting to sign-in in the middle of typing.
  const user = await getCurrentUser();
  if (!user) return [];
  const parsed = duplicateInput.safeParse(input);
  if (!parsed.success) return [];
  const found = await findDuplicates(getDb(), { userId: user.id, ...parsed.data });
  return found.map(({ id: noteId, deckName: name, sense }) => ({ id: noteId, deckName: name, sense }));
}

export type UploadResult = { ok: true; fileName: string } | { ok: false; error: "not_image" | "too_large" | "failed" | "signed-out" };

/**
 * Stores one picture for a Note field (already shrunk in the browser) and
 * returns its file name for the field HTML. The server checks the bytes itself.
 */
export async function uploadMediaAction(form: FormData): Promise<UploadResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signed-out" };
  const file = form.get("file");
  if (!(file instanceof File)) return { ok: false, error: "not_image" };
  if (file.size > MAX_MEDIA_BYTES) return { ok: false, error: "too_large" };
  try {
    const { fileName } = await saveMedia(getDb(), supabaseMediaStore, {
      userId: user.id,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return { ok: true, fileName };
  } catch (error) {
    if (error instanceof MediaError) return { ok: false, error: error.code };
    console.error(error);
    return { ok: false, error: "failed" };
  }
}
