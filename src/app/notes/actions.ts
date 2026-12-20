"use server";

import type { z } from "zod";
import { noteHandlers, type addInput, type duplicateInput, type saveInput } from "@/lib/actions/notes";
import { serverActionContext } from "@/lib/actions/server";

export type { SaveResult, UploadResult } from "@/lib/actions/notes";

// The logic lives in src/lib/actions/notes.ts, shared with the demo.
const handlers = () => noteHandlers(serverActionContext());

export async function addNoteAction(input: z.input<typeof addInput>) {
  return handlers().addNote(input);
}

export async function saveNoteAction(input: z.input<typeof saveInput>) {
  return handlers().saveNote(input);
}

export async function deleteNoteAction(noteId: string) {
  return handlers().deleteNote(noteId);
}

export async function checkDuplicatesAction(input: z.input<typeof duplicateInput>) {
  return handlers().checkDuplicates(input);
}

export async function uploadMediaAction(form: FormData) {
  return handlers().uploadMedia(form);
}
