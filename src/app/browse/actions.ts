"use server";

import type { z } from "zod";
import {
  browseHandlers,
  type createDeckInput,
  type deckInput,
  type deleteInput,
  type moveInput,
  type optionsInput,
  type renameDeckInput,
  type renameTagInput,
  type shareInput,
  type suspendInput,
  type tagIdInput,
  type tagInput,
} from "@/lib/actions/browse";
import { serverActionContext } from "@/lib/actions/server";

export type { BrowseError } from "@/lib/actions/browse";

// The logic lives in src/lib/actions/browse.ts, shared with the demo.
const handlers = () => browseHandlers(serverActionContext());

export async function moveNotesAction(input: z.input<typeof moveInput>) {
  return handlers().moveNotes(input);
}

export async function tagNotesAction(input: z.input<typeof tagInput>) {
  return handlers().tagNotes(input);
}

export async function suspendNotesAction(input: z.input<typeof suspendInput>) {
  return handlers().suspendNotes(input);
}

export async function deleteNotesAction(input: z.input<typeof deleteInput>) {
  return handlers().deleteNotes(input);
}

export async function createDeckAction(input: z.input<typeof createDeckInput>) {
  return handlers().createDeck(input);
}

export async function renameDeckAction(input: z.input<typeof renameDeckInput>) {
  return handlers().renameDeck(input);
}

export async function deleteDeckAction(input: z.input<typeof deckInput>) {
  return handlers().deleteDeck(input);
}

export async function renameTagAction(input: z.input<typeof renameTagInput>) {
  return handlers().renameTag(input);
}

export async function deleteTagAction(input: z.input<typeof tagIdInput>) {
  return handlers().deleteTag(input);
}

export async function setDeckOptionsAction(input: z.input<typeof optionsInput>) {
  return handlers().setDeckOptions(input);
}

export async function shareDeckAction(input: z.input<typeof shareInput>) {
  return handlers().shareDeck(input);
}

export async function stopSharingAction(input: z.input<typeof shareInput>) {
  return handlers().stopSharing(input);
}
