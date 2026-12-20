import { z } from "zod";
import { DeckNameError, joinDeckName, parseDeckName } from "@/lib/core";
import { MAX_BULK_NOTES, deleteNotes, moveNotesToDeck, setNotesSuspended, tagNotes } from "@/lib/data/browse";
import {
  DeckConflictError,
  MAX_DAILY_LIMIT,
  createDeckPath,
  deleteDeck,
  renameDeck,
  setDeckOptions,
} from "@/lib/data/decks";
import { NotFoundError, listDeckNames } from "@/lib/data/notes";
import { shareDeck, stopSharingDeck } from "@/lib/data/share";
import { TagNameError, deleteTag, renameTag } from "@/lib/data/tags";
import type { ActionContext } from "./context";

// Every action checks the User itself and never redirects: a lapsed session
// returns "signed-out" so the list and the selection stay on screen.

export type BrowseError = "signed-out" | "invalid" | "deck-invalid" | "tag-invalid" | "taken" | "into-itself" | "not-found" | "failed";
type Failure = { ok: false; error: BrowseError };

const noteIds = z.array(z.uuid()).min(1).max(MAX_BULK_NOTES);
const deckName = z.string().trim().min(1).max(500);
const tagList = z.array(z.string().max(100)).max(50);

function failure(error: unknown): Failure {
  if (error instanceof DeckNameError) return { ok: false, error: "deck-invalid" };
  if (error instanceof TagNameError) return { ok: false, error: "tag-invalid" };
  if (error instanceof DeckConflictError) return { ok: false, error: error.reason === "taken" ? "taken" : "into-itself" };
  if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
  console.error(error);
  return { ok: false, error: "failed" };
}

export const moveInput = z.object({ noteIds, deckName });
export const tagInput = z.object({ noteIds, add: tagList, remove: tagList });
export const suspendInput = z.object({ noteIds, suspended: z.boolean() });
export const deleteInput = z.object({ noteIds });
export const createDeckInput = z.object({ fullName: deckName });
export const renameDeckInput = z.object({ deckId: z.uuid(), fullName: deckName });
export const deckInput = z.object({ deckId: z.uuid() });
export const renameTagInput = z.object({ tagId: z.uuid(), name: z.string().trim().min(1).max(100) });
export const tagIdInput = z.object({ tagId: z.uuid() });
export const optionsInput = z.object({
  deckId: z.uuid(),
  newPerDay: z.number().int().min(0).max(MAX_DAILY_LIMIT),
  reviewsPerDay: z.number().int().min(0).max(MAX_DAILY_LIMIT),
  production: z.boolean(),
});
export const shareInput = z.object({ deckId: z.uuid() });

/** Browse's actions (src/app/browse/actions.ts on the server). */
export function browseHandlers({ db, getUser, revalidate }: ActionContext) {
  /** Runs one Browse change for the signed-in User, then refreshes Browse and Home's counts. */
  async function run<S extends z.ZodType, T extends object>(
    input: unknown,
    schema: S,
    change: (userId: string, data: z.output<S>) => Promise<T>
  ): Promise<({ ok: true } & T) | Failure> {
    const user = await getUser();
    if (!user) return { ok: false, error: "signed-out" };
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "invalid" };
    try {
      const result = await change(user.id, parsed.data);
      revalidate("/browse");
      revalidate("/decks");
      return { ok: true, ...result };
    } catch (error) {
      return failure(error);
    }
  }

  return {
    /** Moves Notes into a Deck by full name ("English::B2"), creating it if needed. */
    moveNotes: (input: z.input<typeof moveInput>) =>
      run(input, moveInput, (userId, data) => moveNotesToDeck(db, { userId, noteIds: data.noteIds, deckName: data.deckName })),

    /** Adds and removes Tags on Notes. */
    tagNotes: (input: z.input<typeof tagInput>) => run(input, tagInput, (userId, data) => tagNotes(db, { userId, ...data })),

    /** Suspends or unsuspends every Card of the Notes. */
    suspendNotes: (input: z.input<typeof suspendInput>) =>
      run(input, suspendInput, (userId, data) => setNotesSuspended(db, { userId, ...data })),

    /** Deletes Notes with their Cards and Review Log. */
    deleteNotes: (input: z.input<typeof deleteInput>) =>
      run(input, deleteInput, (userId, data) => deleteNotes(db, { userId, noteIds: data.noteIds })),

    /** Creates a Deck (and missing parents). Refuses a name the User already has, ignoring case. */
    createDeck: (input: z.input<typeof createDeckInput>) =>
      run(input, createDeckInput, async (userId, data) => {
        const key = joinDeckName(parseDeckName(data.fullName)).toLocaleLowerCase();
        if ((await listDeckNames(db, userId)).some((d) => d.fullName.toLocaleLowerCase() === key)) {
          throw new DeckConflictError("taken", "A Deck with this name already exists.");
        }
        const deck = await createDeckPath(db, userId, data.fullName);
        return { deckId: deck.id };
      }),

    /** Renames a Deck; a different parent path moves it, Subdecks and Notes included. */
    renameDeck: (input: z.input<typeof renameDeckInput>) =>
      run(input, renameDeckInput, async (userId, data) => {
        const { fullName } = await renameDeck(db, { userId, deckId: data.deckId, fullName: data.fullName });
        return { fullName };
      }),

    /** Deletes a Deck with its Subdecks and all their Notes and Cards. */
    deleteDeck: (input: z.input<typeof deckInput>) =>
      run(input, deckInput, async (userId, data) => {
        await deleteDeck(db, { userId, deckId: data.deckId });
        return {};
      }),

    /** Renames a Tag on every Note; onto an existing Tag it merges, as in Anki. */
    renameTag: (input: z.input<typeof renameTagInput>) =>
      run(input, renameTagInput, async (userId, data) => {
        const { tag } = await renameTag(db, { userId, tagId: data.tagId, to: data.name });
        return { name: tag.name };
      }),

    /** Deletes a Tag, taking it off every Note (the Notes stay). */
    deleteTag: (input: z.input<typeof tagIdInput>) =>
      run(input, tagIdInput, async (userId, data) => {
        await deleteTag(db, { userId, tagId: data.tagId });
        return {};
      }),

    /**
     * Sets a Deck's Options: New Cards and Reviews per day, and Production, which
     * also adds or deletes the Production Cards of the Notes already in the Deck.
     */
    setDeckOptions: (input: z.input<typeof optionsInput>) =>
      run(input, optionsInput, (userId, data) => setDeckOptions(db, { userId, ...data })),

    /** Turns on a Deck's Share Link and returns its token. */
    shareDeck: (input: z.input<typeof shareInput>) =>
      run(input, shareInput, async (userId, data) => ({ token: await shareDeck(db, { userId, deckId: data.deckId }) })),

    /** Turns a Deck's Share Link off. */
    stopSharing: (input: z.input<typeof shareInput>) =>
      run(input, shareInput, async (userId, data) => {
        await stopSharingDeck(db, { userId, deckId: data.deckId });
        return {};
      }),
  };
}
