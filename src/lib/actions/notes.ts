import { z } from "zod";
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
import {
  MissingFieldsError,
  NotFoundError,
  createNote,
  deleteNote,
  findDuplicates,
  updateNote,
} from "@/lib/data/notes";
import type { ActionContext } from "./context";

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

export type UploadResult = { ok: true; fileName: string } | { ok: false; error: "not_image" | "too_large" | "failed" | "signed-out" };

function failure(error: unknown): SaveResult {
  if (error instanceof MissingFieldsError) return { ok: false, error: "missing", fields: error.fields };
  if (error instanceof DeckNameError) return { ok: false, error: "deck-invalid" };
  if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
  console.error(error);
  return { ok: false, error: "failed" };
}

export const addInput = z.object({ deckName: z.string().max(500), noteType: z.enum(NOTE_TYPES), fields, tags });
export const saveInput = z.object({ noteId: id, deckName: z.string().max(500).optional(), fields, tags: tags.optional() });
export const duplicateInput = z.object({
  noteType: z.enum(NOTE_TYPES),
  firstFieldHtml: z.string().max(20_000),
  excludeNoteId: id.optional(),
});

/** Add and Edit's actions (src/app/notes/actions.ts on the server). */
export function noteHandlers({ db, getUser, revalidate, saveMedia }: ActionContext) {
  return {
    /** Adds a Note, creating its Deck path ("English::Adjectives") if needed. */
    async addNote(input: z.input<typeof addInput>): Promise<SaveResult> {
      const user = await getUser();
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
        const { note, cards } = await db.transaction(async (tx) => {
          const deck = await createDeckPath(tx, user.id, name.data);
          return createNote(tx, { userId: user.id, deckId: deck.id, noteType, fields: noteFields, tags: tagNames });
        });
        revalidate("/decks");
        return { ok: true, noteId: note.id, label: fieldText(note.fields[firstField(noteType)]), cardCount: cards.length };
      } catch (error) {
        return failure(error);
      }
    },

    /** Saves an edited Note. Leaving out deckName or tags keeps them as they are (the Study Session's edit panel). */
    async saveNote(input: z.input<typeof saveInput>): Promise<SaveResult> {
      const user = await getUser();
      if (!user) return { ok: false, error: "signed-out" };
      const parsed = saveInput.safeParse(input);
      if (!parsed.success) return { ok: false, error: "failed" };
      const name = parsed.data.deckName === undefined ? null : deckName.safeParse(parsed.data.deckName);
      if (name && !name.success) return { ok: false, error: "deck-invalid" };

      try {
        const { note } = await db.transaction(async (tx) => {
          const deck = name?.success ? await createDeckPath(tx, user.id, name.data) : null;
          return updateNote(tx, {
            userId: user.id,
            noteId: parsed.data.noteId,
            deckId: deck?.id,
            fields: parsed.data.fields as NoteFields,
            tags: parsed.data.tags,
          });
        });
        revalidate("/decks");
        return {
          ok: true,
          noteId: note.id,
          label: fieldText(note.fields[firstField(note.noteType)]),
          cardCount: cardOrdsFor(note.noteType, note.fields).length,
        };
      } catch (error) {
        return failure(error);
      }
    },

    /** Deletes a Note with its Cards and their Review Log. */
    async deleteNote(noteId: string): Promise<{ ok: boolean }> {
      const user = await getUser();
      if (!user) return { ok: false };
      const parsed = id.safeParse(noteId);
      if (!parsed.success) return { ok: false };
      try {
        await deleteNote(db, { userId: user.id, noteId: parsed.data });
        revalidate("/decks");
        return { ok: true };
      } catch (error) {
        if (!(error instanceof NotFoundError)) console.error(error);
        return { ok: false };
      }
    },

    /** The User's Notes with the same first field (Anki's duplicate check). A warning only. */
    async checkDuplicates(
      input: z.input<typeof duplicateInput>
    ): Promise<{ id: string; deckName: string; sense: OtherSense | null }[]> {
      // A background check: when the session has lapsed it finds nothing rather than
      // redirecting to sign-in in the middle of typing.
      const user = await getUser();
      if (!user) return [];
      const parsed = duplicateInput.safeParse(input);
      if (!parsed.success) return [];
      const found = await findDuplicates(db, { userId: user.id, ...parsed.data });
      return found.map(({ id: noteId, deckName: name, sense }) => ({ id: noteId, deckName: name, sense }));
    },

    /**
     * Stores one picture for a Note field (already shrunk in the browser) and
     * returns its file name for the field HTML. The server checks the bytes itself.
     */
    async uploadMedia(form: FormData): Promise<UploadResult> {
      const user = await getUser();
      if (!user) return { ok: false, error: "signed-out" };
      if (!saveMedia) return { ok: false, error: "failed" };
      const file = form.get("file");
      if (!(file instanceof File)) return { ok: false, error: "not_image" };
      if (file.size > MAX_MEDIA_BYTES) return { ok: false, error: "too_large" };
      return saveMedia(user.id, new Uint8Array(await file.arrayBuffer()));
    },
  };
}
