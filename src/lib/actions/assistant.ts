import { z } from "zod";
import { decideAllSuggestions, decideSuggestion, deleteChat, getChatView, setChatTitle, undoTurn, type ChatView } from "@/lib/data/assistant";
import { NotFoundError, getNoteCards, type NoteCard } from "@/lib/data/notes";
import type { ActionContext } from "./context";

// Like the other actions: check the User here and never redirect.

/** The Assistant's actions (src/app/assistant/actions.ts on the server). */
export function assistantHandlers({ db, getUser, revalidate }: ActionContext) {
  return {
    /** The Chat as the panel shows it, after a request finishes or an Undo. */
    async chatView(chatId: string): Promise<ChatView | null> {
      const user = await getUser();
      if (!user || !z.uuid().safeParse(chatId).success) return null;
      try {
        return await getChatView(db, { userId: user.id, chatId });
      } catch (error) {
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },

    /** Undo: reverses everything one Assistant request changed, skipping what the User changed since. */
    async undoTurn(turnId: string) {
      const user = await getUser();
      if (!user || !z.uuid().safeParse(turnId).success) return null;
      try {
        const result = await undoTurn(db, { userId: user.id, turnId });
        revalidate("/decks");
        return result;
      } catch (error) {
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },

    /** Deletes one of the User's Chats; the Notes it made stay. */
    async deleteChat(chatId: string): Promise<boolean> {
      const user = await getUser();
      if (!user || !z.uuid().safeParse(chatId).success) return false;
      try {
        await deleteChat(db, { userId: user.id, chatId });
        revalidate("/assistant");
        return true;
      } catch (error) {
        if (error instanceof NotFoundError) return false;
        throw error;
      }
    },

    /** Renames one of the User's Chats (trimmed, at most 80 characters; empty clears the name). */
    async renameChat(chatId: string, title: string): Promise<boolean> {
      const user = await getUser();
      if (!user || !z.uuid().safeParse(chatId).success || !z.string().max(200).safeParse(title).success) return false;
      try {
        await setChatTitle(db, { userId: user.id, chatId, title });
        revalidate("/assistant");
        return true;
      } catch (error) {
        if (error instanceof NotFoundError) return false;
        throw error;
      }
    },

    /** Accepts (deletes, undoable with the request) or rejects (keeps) one delete Suggestion. */
    async decideSuggestion(suggestionId: string, accept: boolean) {
      const user = await getUser();
      if (!user || !z.uuid().safeParse(suggestionId).success) return null;
      try {
        const result = await decideSuggestion(db, { userId: user.id, suggestionId, accept });
        revalidate("/decks");
        return result;
      } catch (error) {
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },

    /** Keep all or Delete all: every pending Suggestion of one request. */
    async decideAllSuggestions(turnId: string, accept: boolean) {
      const user = await getUser();
      if (!user || !z.uuid().safeParse(turnId).success) return null;
      try {
        const result = await decideAllSuggestions(db, { userId: user.id, turnId, accept });
        revalidate("/decks");
        return result;
      } catch (error) {
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },

    /** Card previews of the User's own Notes (the Cards pane), refreshed as the Assistant works. */
    async noteCards(noteIds: string[]): Promise<NoteCard[] | null> {
      const user = await getUser();
      const parsed = z.array(z.uuid()).max(1000).safeParse(noteIds);
      if (!user || !parsed.success) return null;
      return getNoteCards(db, { userId: user.id, noteIds: parsed.data });
    },
  };
}
