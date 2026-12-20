"use server";

import { assistantHandlers } from "@/lib/actions/assistant";
import { serverActionContext } from "@/lib/actions/server";
import { SOURCE_BUCKET, createSourceUpload } from "@/lib/assistant/sources";
import { getCurrentUser } from "@/lib/auth/session";

// The logic lives in src/lib/actions/assistant.ts, shared with the demo.
const handlers = () => assistantHandlers(serverActionContext());

export async function chatViewAction(chatId: string) {
  return handlers().chatView(chatId);
}

export async function undoTurnAction(turnId: string) {
  return handlers().undoTurn(turnId);
}

export async function deleteChatAction(chatId: string) {
  return handlers().deleteChat(chatId);
}

export async function renameChatAction(chatId: string, title: string) {
  return handlers().renameChat(chatId, title);
}

export async function decideSuggestionAction(suggestionId: string, accept: boolean) {
  return handlers().decideSuggestion(suggestionId, accept);
}

export async function decideAllSuggestionsAction(turnId: string, accept: boolean) {
  return handlers().decideAllSuggestions(turnId, accept);
}

/** A one-time upload URL for a PDF too big to send with the request. Server only: the demo offers no Sources. */
export async function createSourceUploadAction(): Promise<{ bucket: string; path: string; token: string } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const { path, token } = await createSourceUpload(user.id);
  return { bucket: SOURCE_BUCKET, path, token };
}

export async function noteCardsAction(noteIds: string[]) {
  return handlers().noteCards(noteIds);
}
