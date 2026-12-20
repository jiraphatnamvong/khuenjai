"use server";

import { serverActionContext } from "@/lib/actions/server";
import { studyHandlers, type ReviewInput, type UndoReviewInput } from "@/lib/actions/study";

export type { ArriveInfo, EditableNote, NextDeck, QueueResult } from "@/lib/actions/study";

// The logic lives in src/lib/actions/study.ts, shared with the demo.
const handlers = () => studyHandlers(serverActionContext());

export async function reviewAction(input: ReviewInput) {
  return handlers().review(input);
}

export async function undoReviewAction(input: UndoReviewInput) {
  return handlers().undoReview(input);
}

export async function queueAction(deckId: string) {
  return handlers().queue(deckId);
}

export async function arriveAction(deckId: string) {
  return handlers().arrive(deckId);
}

export async function noteForEditAction(noteId: string) {
  return handlers().noteForEdit(noteId);
}
