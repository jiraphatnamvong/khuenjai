"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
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

/** Runs one Browse change for the signed-in User, then refreshes Browse and Home's counts. */
async function run<S extends z.ZodType, T extends object>(
  input: unknown,
  schema: S,
  change: (userId: string, data: z.output<S>) => Promise<T>
): Promise<({ ok: true } & T) | Failure> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signed-out" };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const result = await change(user.id, parsed.data);
    revalidatePath("/browse");
    revalidatePath("/");
    return { ok: true, ...result };
  } catch (error) {
    return failure(error);
  }
}

const moveInput = z.object({ noteIds, deckName });
/** Moves Notes into a Deck by full name ("English::B2"), creating it if needed. */
export async function moveNotesAction(input: z.input<typeof moveInput>) {
  return run(input, moveInput, (userId, data) =>
    moveNotesToDeck(getDb(), { userId, noteIds: data.noteIds, deckName: data.deckName })
  );
}

const tagInput = z.object({ noteIds, add: tagList, remove: tagList });
/** Adds and removes Tags on Notes. */
export async function tagNotesAction(input: z.input<typeof tagInput>) {
  return run(input, tagInput, (userId, data) => tagNotes(getDb(), { userId, ...data }));
}

const suspendInput = z.object({ noteIds, suspended: z.boolean() });
/** Suspends or unsuspends every Card of the Notes. */
export async function suspendNotesAction(input: z.input<typeof suspendInput>) {
  return run(input, suspendInput, (userId, data) =>
    setNotesSuspended(getDb(), { userId, ...data })
  );
}

const deleteInput = z.object({ noteIds });
/** Deletes Notes with their Cards and Review Log. */
export async function deleteNotesAction(input: z.input<typeof deleteInput>) {
  return run(input, deleteInput, (userId, data) =>
    deleteNotes(getDb(), { userId, noteIds: data.noteIds })
  );
}

const createDeckInput = z.object({ fullName: deckName });
/** Creates a Deck (and missing parents). Refuses a name the User already has, ignoring case. */
export async function createDeckAction(input: z.input<typeof createDeckInput>) {
  return run(input, createDeckInput, async (userId, data) => {
    const db = getDb();
    const key = joinDeckName(parseDeckName(data.fullName)).toLocaleLowerCase();
    if ((await listDeckNames(db, userId)).some((d) => d.fullName.toLocaleLowerCase() === key)) {
      throw new DeckConflictError("taken", "A Deck with this name already exists.");
    }
    const deck = await createDeckPath(db, userId, data.fullName);
    return { deckId: deck.id };
  });
}

const renameDeckInput = z.object({ deckId: z.uuid(), fullName: deckName });
/** Renames a Deck; a different parent path moves it, Subdecks and Notes included. */
export async function renameDeckAction(input: z.input<typeof renameDeckInput>) {
  return run(input, renameDeckInput, async (userId, data) => {
    const { fullName } = await renameDeck(getDb(), { userId, deckId: data.deckId, fullName: data.fullName });
    return { fullName };
  });
}

const deckInput = z.object({ deckId: z.uuid() });
/** Deletes a Deck with its Subdecks and all their Notes and Cards. */
export async function deleteDeckAction(input: z.input<typeof deckInput>) {
  return run(input, deckInput, async (userId, data) => {
    await deleteDeck(getDb(), { userId, deckId: data.deckId });
    return {};
  });
}

const renameTagInput = z.object({ tagId: z.uuid(), name: z.string().trim().min(1).max(100) });
/** Renames a Tag on every Note; onto an existing Tag it merges, as in Anki. */
export async function renameTagAction(input: z.input<typeof renameTagInput>) {
  return run(input, renameTagInput, async (userId, data) => {
    const { tag } = await renameTag(getDb(), { userId, tagId: data.tagId, to: data.name });
    return { name: tag.name };
  });
}

const tagInputId = z.object({ tagId: z.uuid() });
/** Deletes a Tag, taking it off every Note (the Notes stay). */
export async function deleteTagAction(input: z.input<typeof tagInputId>) {
  return run(input, tagInputId, async (userId, data) => {
    await deleteTag(getDb(), { userId, tagId: data.tagId });
    return {};
  });
}

const optionsInput = z.object({
  deckId: z.uuid(),
  newPerDay: z.number().int().min(0).max(MAX_DAILY_LIMIT),
  reviewsPerDay: z.number().int().min(0).max(MAX_DAILY_LIMIT),
  production: z.boolean(),
});
/**
 * Sets a Deck's Options: New Cards and Reviews per day, and Production, which
 * also adds or deletes the Production Cards of the Notes already in the Deck.
 */
export async function setDeckOptionsAction(input: z.input<typeof optionsInput>) {
  return run(input, optionsInput, (userId, data) => setDeckOptions(getDb(), { userId, ...data }));
}

const shareInput = z.object({ deckId: z.uuid() });
/** Turns on a Deck's Share Link and returns its token. */
export async function shareDeckAction(input: z.input<typeof shareInput>) {
  return run(input, shareInput, async (userId, data) => ({ token: await shareDeck(getDb(), { userId, deckId: data.deckId }) }));
}

/** Turns a Deck's Share Link off. */
export async function stopSharingAction(input: z.input<typeof shareInput>) {
  return run(input, shareInput, async (userId, data) => {
    await stopSharingDeck(getDb(), { userId, deckId: data.deckId });
    return {};
  });
}
