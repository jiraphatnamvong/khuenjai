"use client";

import type { Route } from "next";
import { useTranslations } from "next-intl";
import { AddShortcut } from "@/app/AddShortcut";
import { AssistantPanel } from "@/app/assistant/AssistantPanel";
import { ChatRail } from "@/app/assistant/ChatRail";
import { turnNoteIds } from "@/app/assistant/turn-notes";
import { BrowseView } from "@/app/browse/BrowseView";
import { HomeContent } from "@/app/decks/HomeContent";
import { toHomeDecks } from "@/app/decks/home-decks";
import { StudyButton } from "@/app/decks/StudyButton";
import type { HomeSigns } from "@/app/decks/types";
import { NoteEditor } from "@/app/notes/NoteEditor";
import { cardStatuses } from "@/app/notes/note-page";
import { StudySession, type StudySigns } from "@/app/study/StudySession";
import { usageDay, wantsProduction, type BrowseSort } from "@/lib/core";
import { getChatView, getUsage, listChats, type ChatView } from "@/lib/data/assistant";
import { browseNotes, browseSidebar } from "@/lib/data/browse";
import { getDeckTree } from "@/lib/data/decks";
import { NotFoundError, getNoteCards, getNoteForEdit, listDeckNames, listTagNames } from "@/lib/data/notes";
import { getStudyQueue } from "@/lib/data/study";
import { fillSign, type SignLabel } from "@/lib/i18n/fill-sign";
import { appPaths } from "@/lib/paths";
import { useDemoQuery, type DemoDb } from "@/demo/store";
import { DemoGate, MISSING } from "./DemoGate";

/**
 * The demo's screens: each reads the demo database the way its app page
 * reads Supabase (src/app/<screen>/page.tsx), then renders the app's own
 * screen with it. Keep the reads in step with those pages.
 */

const paths = appPaths("/demo");

/** A read that may name something the sample data doesn't have. */
async function orMissing<T>(read: Promise<T>): Promise<T | typeof MISSING> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof NotFoundError) return MISSING;
    throw error;
  }
}

const readHome = ({ db, user }: DemoDb) =>
  getDeckTree(db, { userId: user.id, timeZone: user.timeZone, now: new Date() }).then((tree) => ({
    decks: toHomeDecks(tree),
    timeZone: user.timeZone,
  }));

export function DemoHome({ signs }: { signs: HomeSigns }) {
  const query = useDemoQuery(readHome, []);
  return (
    <DemoGate query={query} skeleton="home">
      {({ decks, timeZone }) => (
        <>
          <HomeContent decks={decks} timeZone={timeZone} signs={signs} base={paths.base} />
          <AddShortcut />
        </>
      )}
    </DemoGate>
  );
}

/** Home's floating Study button, for the first Deck with Cards to study. */
export function DemoHomeDock({ studyDeck }: { studyDeck: SignLabel }) {
  const query = useDemoQuery(readHome, []);
  if (query.status !== "ready") return null;
  const next = query.data.decks.find((d) => d.newCount + d.dueCount > 0);
  if (!next) return null;
  return (
    <StudyButton
      floating
      deck={{ id: next.id, fullName: next.fullName, count: next.newCount + next.dueCount }}
      href={paths.study(next.id)}
      label={fillSign(studyDeck, { deck: next.name })}
    />
  );
}

export function DemoStudy({ deckId, signs }: { deckId: string; signs: StudySigns }) {
  // Read once: the session keeps its own queue, as it does in the app.
  const query = useDemoQuery(
    async ({ db, user }) => {
      const [decks, queue] = await Promise.all([
        listDeckNames(db, user.id),
        orMissing(getStudyQueue(db, { userId: user.id, timeZone: user.timeZone, now: new Date(), deckId })),
      ]);
      const deck = decks.find((d) => d.id === deckId);
      return deck && queue !== MISSING ? { deck, decks, queue } : MISSING;
    },
    [deckId],
    { live: false }
  );
  return (
    <DemoGate query={query} skeleton="card">
      {({ deck, decks, queue }) => (
        <StudySession
          key={deck.id}
          deck={{ id: deck.id, fullName: deck.fullName }}
          deckNames={Object.fromEntries(decks.map((d) => [d.id, d.fullName]))}
          initialQueue={queue}
          signs={signs}
        />
      )}
    </DemoGate>
  );
}

export function DemoBrowse({ heading, q, sort, n }: { heading: React.ReactNode; q: string; sort: BrowseSort; n: number }) {
  const query = useDemoQuery(
    async ({ db, user }) => {
      const [{ total, rows }, sidebar] = await Promise.all([
        browseNotes(db, { userId: user.id, query: q, sort, limit: n, timeZone: user.timeZone }),
        browseSidebar(db, user.id),
      ]);
      return { total, rows, sidebar };
    },
    [q, sort, n]
  );
  return (
    <DemoGate query={query} skeleton="list">
      {({ total, rows, sidebar }) => (
        <BrowseView
          heading={heading}
          q={q}
          sort={sort}
          n={n}
          total={total}
          rows={rows}
          decks={sidebar.decks}
          tags={sidebar.tags}
        />
      )}
    </DemoGate>
  );
}

/** The Chat the path names, the latest one, or none for "new" (as the app's Assistant page decides). */
async function openChat({ db, user }: DemoDb, requested: string | undefined): Promise<ChatView | null> {
  const load = async (chatId: string | undefined) =>
    chatId ? orMissing(getChatView(db, { userId: user.id, chatId })).then((c) => (c === MISSING ? null : c)) : null;
  if (requested === "new") return null;
  if (requested) return load(requested);
  return load((await listChats(db, user.id))[0]?.id);
}

export function DemoAssistantPanel({ requested, title }: { requested: string | undefined; title: SignLabel }) {
  // Read once per Chat: the panel keeps the Chat up to date itself.
  const query = useDemoQuery(
    async (demo) => {
      const { db, user } = demo;
      const [chats, used, chat] = await Promise.all([
        listChats(db, user.id),
        getUsage(db, { userId: user.id, day: usageDay(new Date(), user.timeZone).key }),
        openChat(demo, requested),
      ]);
      const cards = chat ? await getNoteCards(db, { userId: user.id, noteIds: chat.turns.flatMap(turnNoteIds) }) : [];
      return { chats, used, chat, cards, limit: user.usageLimit };
    },
    [requested],
    { live: false }
  );
  return (
    <DemoGate query={query} skeleton="panels">
      {({ chats, used, chat, cards, limit }) => (
        <AssistantPanel
          key={chat?.id ?? "new"}
          initialChat={chat}
          initialCards={cards}
          chats={chats}
          used={used}
          limit={limit}
          configured
          title={title}
        />
      )}
    </DemoGate>
  );
}

export function DemoChatRail({ requested }: { requested: string | undefined }) {
  const query = useDemoQuery(
    async (demo) => {
      const [chats, chat] = await Promise.all([listChats(demo.db, demo.user.id), openChat(demo, requested)]);
      return { chats, openId: chat?.id ?? null };
    },
    [requested]
  );
  if (query.status !== "ready") return null;
  return <ChatRail chats={query.data.chats} openId={query.data.openId} />;
}

export function DemoNewNote() {
  const query = useDemoQuery(
    async ({ db, user }) => {
      const [decks, tagNames] = await Promise.all([listDeckNames(db, user.id), listTagNames(db, user.id)]);
      return { decks, tagNames };
    },
    [],
    { live: false }
  );
  return (
    <DemoGate query={query} skeleton="form">
      {({ decks, tagNames }) => (
        <NoteEditor
          mode={{ kind: "add" }}
          decks={decks}
          tagNames={tagNames}
          initial={{ deckName: decks[0]?.fullName ?? "", noteType: "vocabulary", fields: {}, tags: [] }}
        />
      )}
    </DemoGate>
  );
}

export function DemoEditNote({ noteId, returnTo }: { noteId: string; returnTo: Route }) {
  const t = useTranslations("note");
  const query = useDemoQuery(
    async ({ db, user }) => {
      const [note, decks, tagNames] = await Promise.all([
        orMissing(getNoteForEdit(db, { userId: user.id, noteId })),
        listDeckNames(db, user.id),
        listTagNames(db, user.id),
      ]);
      return note === MISSING ? MISSING : { note, decks, tagNames, cards: cardStatuses(note.cards, { timeZone: user.timeZone, t }) };
    },
    [noteId],
    { live: false }
  );
  return (
    <DemoGate query={query} skeleton="form">
      {({ note, decks, tagNames, cards }) => (
        <NoteEditor
          key={note.id}
          mode={{
            kind: "edit",
            noteId: note.id,
            cards,
            returnTo,
            hadProduction: note.noteType === "vocabulary" && wantsProduction(note.fields),
          }}
          decks={decks}
          tagNames={tagNames}
          initial={{ deckName: note.deckName, noteType: note.noteType, fields: note.fields, tags: note.tags }}
        />
      )}
    </DemoGate>
  );
}
