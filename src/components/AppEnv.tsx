"use client";

import { createContext, useContext } from "react";
import {
  chatViewAction,
  decideAllSuggestionsAction,
  decideSuggestionAction,
  deleteChatAction,
  renameChatAction,
  noteCardsAction,
  undoTurnAction,
} from "@/app/assistant/actions";
import {
  createDeckAction,
  deleteDeckAction,
  deleteNotesAction,
  deleteTagAction,
  moveNotesAction,
  renameDeckAction,
  renameTagAction,
  setDeckOptionsAction,
  shareDeckAction,
  stopSharingAction,
  suspendNotesAction,
  tagNotesAction,
} from "@/app/browse/actions";
import {
  addNoteAction,
  checkDuplicatesAction,
  deleteNoteAction,
  saveNoteAction,
  uploadMediaAction,
} from "@/app/notes/actions";
import { arriveAction, noteForEditAction, queueAction, reviewAction, undoReviewAction } from "@/app/study/actions";
import type { AssistantEvent } from "@/lib/assistant/run-turn";
import type { assistantHandlers } from "@/lib/actions/assistant";
import type { browseHandlers } from "@/lib/actions/browse";
import type { noteHandlers } from "@/lib/actions/notes";
import type { studyHandlers } from "@/lib/actions/study";
import { appPaths, type AppPaths } from "@/lib/paths";

/** One Assistant request as the panel sends it: streams events until "done" or "error". */
export type AssistantRequest = {
  chatId?: string;
  text: string;
  source?: unknown;
};
export type SendAssistantRequest = (
  request: AssistantRequest,
  onEvent: (event: AssistantEvent) => void,
  signal?: AbortSignal
) => Promise<void>;

/**
 * What the screens call and link to. The app uses its server actions and real
 * paths; the demo (src/app/demo) swaps in the same handlers running on an
 * in-browser database, and paths under /demo. Screens never import actions
 * directly, so both stay one set of components.
 */
export type AppEnv = {
  paths: AppPaths;
  study: ReturnType<typeof studyHandlers>;
  browse: ReturnType<typeof browseHandlers>;
  notes: ReturnType<typeof noteHandlers>;
  assistant: ReturnType<typeof assistantHandlers> & { send: SendAssistantRequest };
  /** What this place offers: the demo has no pictures, Sources or Share Links. */
  features: { pictures: boolean; sources: boolean; sharing: boolean };
  /** Shown instead of a feature the demo doesn't offer. */
  demo: boolean;
};

/**
 * Streams /api/assistant: newline-delimited AssistantEvent JSON. Throws
 * Error("signed_out") on 401 and Error("failed") on any other refusal.
 */
const sendToServer: SendAssistantRequest = async (request, onEvent, signal) => {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (response.status === 401) throw new Error("signed_out");
  if (!response.ok || !response.body) throw new Error("failed");

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim()) onEvent(JSON.parse(line) as AssistantEvent);
    }
  }
};

const serverEnv: AppEnv = {
  paths: appPaths(),
  study: {
    review: reviewAction,
    undoReview: undoReviewAction,
    queue: queueAction,
    arrive: arriveAction,
    noteForEdit: noteForEditAction,
  },
  browse: {
    moveNotes: moveNotesAction,
    tagNotes: tagNotesAction,
    suspendNotes: suspendNotesAction,
    deleteNotes: deleteNotesAction,
    createDeck: createDeckAction,
    renameDeck: renameDeckAction,
    deleteDeck: deleteDeckAction,
    renameTag: renameTagAction,
    deleteTag: deleteTagAction,
    setDeckOptions: setDeckOptionsAction,
    shareDeck: shareDeckAction,
    stopSharing: stopSharingAction,
  },
  notes: {
    addNote: addNoteAction,
    saveNote: saveNoteAction,
    deleteNote: deleteNoteAction,
    checkDuplicates: checkDuplicatesAction,
    uploadMedia: uploadMediaAction,
  },
  assistant: {
    chatView: chatViewAction,
    undoTurn: undoTurnAction,
    deleteChat: deleteChatAction,
    renameChat: renameChatAction,
    decideSuggestion: decideSuggestionAction,
    decideAllSuggestions: decideAllSuggestionsAction,
    noteCards: noteCardsAction,
    send: sendToServer,
  },
  features: { pictures: true, sources: true, sharing: true },
  demo: false,
};

const AppEnvContext = createContext<AppEnv>(serverEnv);

export function AppEnvProvider({ value, children }: { value: AppEnv; children: React.ReactNode }) {
  return <AppEnvContext.Provider value={value}>{children}</AppEnvContext.Provider>;
}

/** The actions, paths and features of where the screen runs: the app by default, or the demo. */
export function useAppEnv(): AppEnv {
  return useContext(AppEnvContext);
}
