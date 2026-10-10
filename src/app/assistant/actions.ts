"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { SOURCE_BUCKET, createSourceUpload } from "@/lib/assistant/sources";
import { getCurrentUser } from "@/lib/auth/session";
import { decideSuggestion, deleteChat, getChatView, undoTurn, type ChatView } from "@/lib/data/assistant";
import { NotFoundError, getNoteCards, type NoteCard } from "@/lib/data/notes";

// Like the other actions: check the User here and never redirect.

/** The Chat as the panel shows it, after a request finishes or an Undo. */
export async function chatViewAction(chatId: string): Promise<ChatView | null> {
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(chatId).success) return null;
  try {
    return await getChatView(getDb(), { userId: user.id, chatId });
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/** Undo: reverses everything one Assistant request changed, skipping what the User changed since. */
export async function undoTurnAction(turnId: string) {
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(turnId).success) return null;
  try {
    const result = await undoTurn(getDb(), { userId: user.id, turnId });
    revalidatePath("/");
    return result;
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/** Deletes one of the User's Chats; the Notes it made stay. */
export async function deleteChatAction(chatId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(chatId).success) return false;
  try {
    await deleteChat(getDb(), { userId: user.id, chatId });
    revalidatePath("/assistant");
    return true;
  } catch (error) {
    if (error instanceof NotFoundError) return false;
    throw error;
  }
}

/** Accepts (deletes) or rejects (keeps) one delete Suggestion. */
export async function decideSuggestionAction(suggestionId: string, accept: boolean) {
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(suggestionId).success) return null;
  try {
    const result = await decideSuggestion(getDb(), { userId: user.id, suggestionId, accept });
    revalidatePath("/");
    return result;
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/** A one-time upload URL for a PDF too big to send with the request. */
export async function createSourceUploadAction(): Promise<{ bucket: string; path: string; token: string } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const { path, token } = await createSourceUpload(user.id);
  return { bucket: SOURCE_BUCKET, path, token };
}

/** Card previews of the User's own Notes (the Cards pane), refreshed as the Assistant works. */
export async function noteCardsAction(noteIds: string[]): Promise<NoteCard[] | null> {
  const user = await getCurrentUser();
  const parsed = z.array(z.uuid()).max(1000).safeParse(noteIds);
  if (!user || !parsed.success) return null;
  return getNoteCards(getDb(), { userId: user.id, noteIds: parsed.data });
}
