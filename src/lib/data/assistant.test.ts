import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { assistantChanges, cards, decks, media, noteMedia, notes, reviewLogs, shareLinks, suggestions, tags, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { CardState, Rating, createScheduler } from "@/lib/core";
import {
  NO_REPLY_TEXT,
  TurnClosedError,
  TurnUndoneError,
  addUsageTokens,
  appendMessage,
  assertOpenTurn,
  assistantCreateNotes,
  assistantDeckTree,
  assistantDelete,
  assistantEditNotes,
  assistantGetNotes,
  assistantMoveNotes,
  assistantRenameDeck,
  assistantRenameTag,
  assistantSearchNotes,
  assistantTagNotes,
  claimUsage,
  createChat,
  decideAllSuggestions,
  decideSuggestion,
  finishOpenTurn,
  finishTurn,
  deleteChat,
  forgetChatOfTurn,
  getChatView,
  getTranscript,
  getUsage,
  listChats,
  setChatTitle,
  startTurn,
  suggestDeletes,
  undoTurn,
} from "./assistant";
import { createDeckPath, getDeckTree, setDeckOptions } from "./decks";
import { NotFoundError, createNote, getNoteForEdit, listDeckNames, listTagNames, updateNote } from "./notes";
import { shareDeck } from "./share";
import { recordReview } from "./study";

const timeZone = "Asia/Bangkok";
const now = new Date("2026-10-02T03:00:00Z");
const later = new Date("2026-10-02T03:05:00Z");
const scheduler = createScheduler({ enable_fuzz: false });
const ploy = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

let db: Db;

beforeEach(async () => {
  ({ db } = await createTestDb());
  await db.insert(users).values([
    { id: ploy, email: "ploy@example.com" },
    { id: other, email: "other@example.com" },
  ]);
});

async function newTurn(userId = ploy, text = "make me some cards") {
  const chat = await createChat(db, { userId, now });
  const { turnId } = await startTurn(db, { userId, chatId: chat.id, text, now });
  return { chatId: chat.id, turnId };
}

const vocab = (word: string, extra: Record<string, string> = {}) => ({
  deck: "English::Adjectives",
  noteType: "vocabulary" as const,
  fields: { word, meaning_th: `${word} (th)`, ...extra },
});

async function noteRow(id: string) {
  const [row] = await db.select().from(notes).where(eq(notes.id, id));
  return row;
}

describe("Chats and the transcript", () => {
  it("appends messages in order and returns the content blocks exactly as stored", async () => {
    const { chatId, turnId } = await newTurn();
    const assistantBlocks = [
      { type: "thinking", thinking: "Let me plan…", signature: "c2lnbmF0dXJl" },
      { type: "text", text: "I'll add them." },
      { type: "tool_use", id: "toolu_01", name: "create_notes", input: { notes: [{ deck: "A", fields: { front: "猫" } }] } },
    ];
    const toolResult = [{ type: "tool_result", tool_use_id: "toolu_01", content: [{ type: "text", text: '{"ok":1}' }], is_error: false }];
    await appendMessage(db, {
      userId: ploy,
      chatId,
      turnId,
      role: "assistant",
      content: assistantBlocks,
      model: "claude-test",
      usage: { input: 100, output: 20, cacheRead: 5, cacheWrite: 7 },
    });
    await appendMessage(db, { userId: ploy, chatId, turnId, role: "user", content: toolResult });
    await appendMessage(db, { userId: ploy, chatId, turnId, role: "assistant", content: [{ type: "text", text: "Done." }] });

    const transcript = await getTranscript(db, { userId: ploy, chatId });
    expect(transcript).toEqual([
      { role: "user", content: [{ type: "text", text: "make me some cards" }] },
      { role: "assistant", content: assistantBlocks },
      { role: "user", content: toolResult },
      { role: "assistant", content: [{ type: "text", text: "Done." }] },
    ]);

    const view = await getChatView(db, { userId: ploy, chatId });
    expect(view.turns[0]).toMatchObject({ userText: "make me some cards", replyText: "I'll add them.\n\nDone.", status: "running" });
    await finishTurn(db, { userId: ploy, turnId, status: "done" });
    expect((await getChatView(db, { userId: ploy, chatId })).turns[0].status).toBe("done");
  });

  it("closes a request that never got a reply before the next one, so the two are never read together", async () => {
    const { chatId, turnId } = await newTurn();
    const next = await startTurn(db, { userId: ploy, chatId, text: "something else", now: later });

    expect(await getTranscript(db, { userId: ploy, chatId })).toEqual([
      { role: "user", content: [{ type: "text", text: "make me some cards" }] },
      { role: "assistant", content: [{ type: "text", text: NO_REPLY_TEXT }] },
      { role: "user", content: [{ type: "text", text: "something else" }] },
    ]);
    const view = await getChatView(db, { userId: ploy, chatId });
    expect(view.turns.map((t) => [t.id, t.status, t.replyText])).toEqual([
      [turnId, "error", ""],
      [next.turnId, "running", ""],
    ]);

    // A request that was answered is left alone.
    await appendMessage(db, {
      userId: ploy,
      chatId,
      turnId: next.turnId,
      role: "assistant",
      content: [{ type: "text", text: "Done." }],
    });
    await startTurn(db, { userId: ploy, chatId, text: "third", now: later });
    expect((await getTranscript(db, { userId: ploy, chatId })).map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
      "user",
    ]);
  });

  it("finishes a Claude Code request once, and refuses requests that are answered, finished or undone", async () => {
    const { chatId, turnId } = await newTurn();
    await assertOpenTurn(db, { userId: ploy, turnId });
    await expect(finishOpenTurn(db, { userId: other, turnId, text: "x", status: "done" })).rejects.toThrow(
      NotFoundError
    );
    expect(await finishOpenTurn(db, { userId: ploy, turnId, text: "Added 3 Notes.", status: "done" })).toEqual({
      chatId,
    });
    const view = await getChatView(db, { userId: ploy, chatId });
    expect(view.turns[0]).toMatchObject({ status: "done", replyText: "Added 3 Notes." });
    await expect(finishOpenTurn(db, { userId: ploy, turnId, text: "again", status: "error" })).rejects.toThrow(
      TurnClosedError
    );
    await expect(assertOpenTurn(db, { userId: ploy, turnId })).rejects.toThrow(TurnClosedError);

    // An app request already answered by the model (still running) is refused too.
    const app = await newTurn();
    await appendMessage(db, {
      userId: ploy,
      chatId: app.chatId,
      turnId: app.turnId,
      role: "assistant",
      content: [{ type: "text", text: "On it." }],
    });
    await expect(assertOpenTurn(db, { userId: ploy, turnId: app.turnId })).rejects.toThrow(TurnClosedError);

    const undone = await newTurn();
    await undoTurn(db, { userId: ploy, turnId: undone.turnId });
    await expect(assertOpenTurn(db, { userId: ploy, turnId: undone.turnId })).rejects.toThrow(TurnClosedError);
  });

  it("forgets a Claude Code request's Chat but keeps the Notes it saved", async () => {
    const { chatId, turnId } = await newTurn();
    await assistantCreateNotes(db, {
      userId: ploy,
      turnId,
      now,
      notes: [{ deck: "English", noteType: "basic", fields: { front: "a", back: "b" } }],
    });
    await finishOpenTurn(db, { userId: ploy, turnId, text: "Added 1 Note.", status: "done" });
    await expect(forgetChatOfTurn(db, { userId: other, turnId })).rejects.toThrow(NotFoundError);

    await forgetChatOfTurn(db, { userId: ploy, turnId });
    expect(await listChats(db, ploy)).toEqual([]);
    expect(await db.select().from(assistantChanges)).toEqual([]);
    expect(await db.select().from(notes)).toHaveLength(1);
    await expect(getChatView(db, { userId: ploy, chatId })).rejects.toThrow(NotFoundError);
  });

  it("deletes a Chat with its Undo, keeps its Notes, and only for its own User", async () => {
    const { chatId, turnId } = await newTurn();
    await assistantCreateNotes(db, {
      userId: ploy,
      turnId,
      now,
      notes: [{ deck: "English", noteType: "basic", fields: { front: "a", back: "b" } }],
    });
    await expect(deleteChat(db, { userId: other, chatId })).rejects.toThrow(NotFoundError);
    await expect(deleteChat(db, { userId: ploy, chatId: "not-a-uuid" })).rejects.toThrow(NotFoundError);

    await deleteChat(db, { userId: ploy, chatId });
    expect(await listChats(db, ploy)).toEqual([]);
    expect(await db.select().from(assistantChanges)).toEqual([]);
    expect(await db.select().from(notes)).toHaveLength(1);
    await expect(getChatView(db, { userId: ploy, chatId })).rejects.toThrow(NotFoundError);
  });

  it("lists Chats newest first and trims titles", async () => {
    const a = await createChat(db, { userId: ploy, now });
    const b = await createChat(db, { userId: ploy, now });
    await startTurn(db, { userId: ploy, chatId: a.id, text: "hi", now: later });
    await setChatTitle(db, { userId: ploy, chatId: a.id, title: `  ${"ก".repeat(100)}  ` });
    const list = await listChats(db, ploy);
    expect(list.map((c) => c.id)).toEqual([a.id, b.id]);
    expect(list[0].title).toBe("ก".repeat(80));
    expect(await listChats(db, other)).toEqual([]);
  });

  it("counts a Chat's direct deletes that Undo can still bring back", async () => {
    const deck = await createDeckPath(db, ploy, "D");
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "b" }, now });
    const { chatId, turnId } = await newTurn();
    expect((await listChats(db, ploy))[0].undoableDeletes).toBe(0);

    await assistantDelete(db, { userId: ploy, turnId, items: [{ kind: "note", target: note.id }], now });
    expect(await listChats(db, ploy)).toMatchObject([{ id: chatId, undoableDeletes: 1 }]);

    await undoTurn(db, { userId: ploy, turnId, now: later });
    expect((await listChats(db, ploy))[0].undoableDeletes).toBe(0);
  });

  it("keeps every Chat entry point to its own User", async () => {
    const { chatId, turnId } = await newTurn();
    await expect(getTranscript(db, { userId: other, chatId })).rejects.toThrow(NotFoundError);
    await expect(getChatView(db, { userId: other, chatId })).rejects.toThrow(NotFoundError);
    await expect(startTurn(db, { userId: other, chatId, text: "x", now })).rejects.toThrow(NotFoundError);
    await expect(
      appendMessage(db, { userId: other, chatId, turnId, role: "assistant", content: [] })
    ).rejects.toThrow(NotFoundError);
    await expect(setChatTitle(db, { userId: other, chatId, title: "x" })).rejects.toThrow(NotFoundError);
    await expect(finishTurn(db, { userId: other, turnId, status: "done" })).rejects.toThrow(NotFoundError);
    await expect(undoTurn(db, { userId: other, turnId })).rejects.toThrow(NotFoundError);
    await expect(getTranscript(db, { userId: ploy, chatId: "not-a-uuid" })).rejects.toThrow(NotFoundError);

    // Another User's turn can't be written into, and another User's Notes can't be touched.
    await expect(
      assistantCreateNotes(db, { userId: other, turnId, notes: [vocab("fabulous")] })
    ).rejects.toThrow(NotFoundError);
    const mine = await assistantCreateNotes(db, { userId: ploy, turnId, notes: [vocab("fabulous")] });
    const noteId = mine.ok[0].targetId;
    const theirs = await newTurn(other);
    const t = theirs.turnId;
    const notFound = { ok: [], failed: [{ index: 0, error: "Note not found" }] };
    expect(await assistantEditNotes(db, { userId: other, turnId: t, edits: [{ noteId, fields: { word: "x" } }] })).toEqual(notFound);
    expect(await assistantMoveNotes(db, { userId: other, turnId: t, noteIds: [noteId], deck: "Mine" })).toEqual(notFound);
    expect(await assistantTagNotes(db, { userId: other, turnId: t, noteIds: [noteId], add: ["x"], remove: [] })).toEqual(notFound);
    expect(await suggestDeletes(db, { userId: other, turnId: t, items: [{ kind: "note", target: noteId }] })).toEqual(notFound);
    expect(
      (await assistantRenameDeck(db, { userId: other, turnId: t, deck: "English", to: "Hacked" })).failed[0].error
    ).toBe("Deck not found: English");
    expect((await assistantGetNotes(db, { userId: other, ids: [noteId] })).notFound).toEqual([noteId]);
    expect((await assistantSearchNotes(db, { userId: other })).total).toBe(0);
    // Only the Deck the move made for that User.
    expect((await assistantDeckTree(db, { userId: other, timeZone, now })).map((d) => d.fullName)).toEqual(["Mine"]);
    expect((await getNoteForEdit(db, { userId: ploy, noteId })).fields.word).toBe("fabulous");
  });
});

describe("Usage Limit", () => {
  it("lets exactly one of two parallel requests take the last one", async () => {
    const day = "2026-10-02";
    expect(await claimUsage(db, { userId: ploy, day, limit: 3 })).toEqual({ ok: true, used: 1 });
    expect(await claimUsage(db, { userId: ploy, day, limit: 3 })).toEqual({ ok: true, used: 2 });
    const both = await Promise.all([
      claimUsage(db, { userId: ploy, day, limit: 3 }),
      claimUsage(db, { userId: ploy, day, limit: 3 }),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, used: 3 });
    expect(await getUsage(db, { userId: ploy, day })).toBe(3);
    expect(await getUsage(db, { userId: other, day })).toBe(0);
    expect(await getUsage(db, { userId: ploy, day: "2026-10-03" })).toBe(0);
    expect(await claimUsage(db, { userId: other, day, limit: 0 })).toEqual({ ok: false, used: 0 });

    await addUsageTokens(db, { userId: ploy, day, input: 1000, output: 200 });
    await addUsageTokens(db, { userId: ploy, day, input: 10, output: 2 });
    await addUsageTokens(db, { userId: other, day: "2026-10-05", input: 1, output: 1 });
    expect(await getUsage(db, { userId: ploy, day })).toBe(3);
    expect(await getUsage(db, { userId: other, day: "2026-10-05" })).toBe(0);
  });
});

describe("assistantCreateNotes", () => {
  it("creates Notes and their Deck path, reports refused items, and Undo removes Notes and the new Decks", async () => {
    await createDeckPath(db, ploy, "English");
    const { chatId, turnId } = await newTurn();
    const result = await assistantCreateNotes(db, {
      userId: ploy,
      turnId,
      notes: [
        vocab("fabulous", { example: "<b>fabulous</b><script>x</script>" }),
        { deck: "English::Adjectives", noteType: "vocabulary", fields: { word: "lonely" } },
        { deck: " :: ", noteType: "basic", fields: { front: "a", back: "b" } },
        { deck: "English::Verbs", noteType: "basic", fields: { Front: "a" } as never },
        { ...vocab("superb"), tags: ["b2"] },
      ],
      now,
    });
    expect(result.ok.map((r) => r.label)).toEqual(["fabulous", "superb"]);
    expect(result.failed).toEqual([
      { index: 1, error: "missing fields: meaning_th" },
      { index: 2, error: "A Deck name part cannot be empty" },
      { index: 3, error: "unknown fields for basic: Front (its fields: front, back)" },
    ]);
    // The refused Note's Deck path was rolled back with it.
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual(["English", "English::Adjectives"]);
    expect((await noteRow(result.ok[0].targetId)).fields.example).toBe("<b>fabulous</b>");

    const view = await getChatView(db, { userId: ploy, chatId });
    expect(view.turns[0].changes).toEqual([
      { kind: "create_deck", items: [{ targetId: expect.any(String), label: "English::Adjectives", undone: false }] },
      {
        kind: "create_note",
        items: [
          { targetId: result.ok[0].targetId, label: "fabulous", undone: false },
          { targetId: result.ok[1].targetId, label: "superb", undone: false },
        ],
      },
    ]);
    expect(view.turns[0].canUndo).toBe(true);

    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 3, skipped: [] });
    expect(await db.select().from(notes)).toHaveLength(0);
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual(["English"]);
    const after = (await getChatView(db, { userId: ploy, chatId })).turns[0];
    expect(after.canUndo).toBe(false);
    expect(after.undoneAt).toEqual(later);
    expect(after.changes.flatMap((g) => g.items).every((i) => i.undone)).toBe(true);

    // A second click does nothing, and the undone turn can't write any more.
    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 0, skipped: [] });
    await expect(assistantCreateNotes(db, { userId: ploy, turnId, notes: [vocab("x")] })).rejects.toThrow(TurnUndoneError);
  });

  it("skips a created Note edited by hand since, and one whose Card was studied since", async () => {
    const { turnId } = await newTurn();
    const { ok } = await assistantCreateNotes(db, {
      userId: ploy,
      turnId,
      notes: [vocab("edited"), vocab("studied"), vocab("untouched")],
      now,
    });
    const [edited, studied] = ok.map((r) => r.targetId);
    await updateNote(db, { userId: ploy, noteId: edited, fields: { word: "edited", meaning_th: "mine now" }, now: later });
    const [card] = await db.select().from(cards).where(eq(cards.noteId, studied));
    await recordReview(db, { userId: ploy, now: later, cardId: card.id, rating: Rating.Good, scheduler });

    const result = await undoTurn(db, { userId: ploy, turnId, now: later });
    expect(result).toEqual({
      undone: 1,
      skipped: [
        // The new Decks still hold the two kept Notes.
        { label: "English", reason: "not_empty" },
        { label: "English::Adjectives", reason: "not_empty" },
        { label: "edited", reason: "edited_since" },
        { label: "studied", reason: "studied_since" },
      ],
    });
    expect((await db.select().from(notes)).map((n) => n.firstFieldText).sort()).toEqual(["edited", "studied"]);
  });

  it("skips undoing a new Deck the User has filed a Note into by hand", async () => {
    const { turnId } = await newTurn();
    const { ok } = await assistantCreateNotes(db, { userId: ploy, turnId, notes: [{ ...vocab("x"), deck: "Fresh" }], now });
    expect(ok).toHaveLength(1);
    const fresh = await createDeckPath(db, ploy, "Fresh");
    await createNote(db, { userId: ploy, deckId: fresh.id, noteType: "basic", fields: { front: "mine", back: "b" }, now: later });

    const result = await undoTurn(db, { userId: ploy, turnId, now: later });
    expect(result).toEqual({ undone: 1, skipped: [{ label: "Fresh", reason: "not_empty" }] });
    expect((await db.select().from(notes)).map((n) => n.firstFieldText)).toEqual(["mine"]);
  });

  it("ticks Production on new Vocabulary Notes unless add_production is 'n'", async () => {
    const { turnId } = await newTurn();
    const { ok } = await assistantCreateNotes(db, {
      userId: ploy,
      turnId,
      now,
      notes: [vocab("both"), vocab("only", { add_production: "n" }), vocab("asked", { add_production: "y" })],
    });
    const cardsOf = async (i: number) =>
      (await db.select().from(cards).where(eq(cards.noteId, ok[i].targetId))).map((c) => c.ord).sort();
    expect(await cardsOf(0)).toEqual([0, 1]);
    expect(await cardsOf(1)).toEqual([0]);
    expect(await cardsOf(2)).toEqual([0, 1]);
    expect((await noteRow(ok[1].targetId)).fields.add_production).toBe("");
  });

  it("follows the Deck's Production option when add_production is left out", async () => {
    const deck = await createDeckPath(db, ploy, "English::Adjectives");
    await setDeckOptions(db, { userId: ploy, deckId: deck.id, newPerDay: 20, reviewsPerDay: 200, production: false });
    const { turnId } = await newTurn();
    const { ok } = await assistantCreateNotes(db, {
      userId: ploy,
      turnId,
      now,
      notes: [vocab("plain"), vocab("asked", { add_production: "y" }), { ...vocab("fresh"), deck: "English::New" }],
    });
    const cardsOf = async (i: number) =>
      (await db.select().from(cards).where(eq(cards.noteId, ok[i].targetId))).map((c) => c.ord).sort();
    expect(await cardsOf(0)).toEqual([0]);
    expect(await cardsOf(1)).toEqual([0, 1]);
    // A Deck the request creates has Production on, as every new Deck does.
    expect(await cardsOf(2)).toEqual([0, 1]);
  });
});

describe("assistantEditNotes", () => {
  it("patches only the given fields, can tick Production but never untick it, and Undo restores the old fields", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const { note } = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "vocabulary",
      fields: { word: "fabulous", meaning_th: "ยอดเยี่ยม", example: "So fabulous.", add_production: "y" },
      now,
    });
    const { note: plain } = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "vocabulary",
      fields: { word: "plain", meaning_th: "ธรรมดา" },
      now,
    });
    const { chatId, turnId } = await newTurn();
    const result = await assistantEditNotes(db, {
      userId: ploy,
      turnId,
      edits: [
        { noteId: note.id, fields: { mnemonic: "fab = แฟบ", add_production: "" } },
        { noteId: plain.id, fields: { add_production: "y" } },
        { noteId: "00000000-0000-4000-8000-00000000dead", fields: { word: "x" } },
        { noteId: "garbage", fields: { word: "x" } },
        { noteId: plain.id, fields: { front: "x" } as never },
      ],
      now: later,
    });
    expect(result.ok.map((r) => r.label)).toEqual(["fabulous", "plain"]);
    expect(result.failed.map((f) => f.index)).toEqual([2, 3, 4]);
    expect(result.failed[0].error).toBe("Note not found");

    const edited = await getNoteForEdit(db, { userId: ploy, noteId: note.id });
    expect(edited.fields).toMatchObject({ word: "fabulous", example: "So fabulous.", mnemonic: "fab = แฟบ", add_production: "y" });
    expect(edited.cards.map((c) => c.ord)).toEqual([0, 1]);
    expect((await getNoteForEdit(db, { userId: ploy, noteId: plain.id })).cards.map((c) => c.ord)).toEqual([0, 1]);
    expect((await noteRow(note.id)).version).toBe(2);

    // Study the Production Card the edit added to "plain": Undo keeps that Card.
    const production = (await getNoteForEdit(db, { userId: ploy, noteId: plain.id })).cards.find((c) => c.ord === 1)!;
    await recordReview(db, { userId: ploy, now: later, cardId: production.id, rating: Rating.Good, scheduler });

    const undo = await undoTurn(db, { userId: ploy, turnId, now: later });
    expect(undo).toEqual({ undone: 2, skipped: [{ label: "plain", reason: "studied_since" }] });
    expect((await getNoteForEdit(db, { userId: ploy, noteId: note.id })).fields.mnemonic).toBe("");
    const plainAfter = await getNoteForEdit(db, { userId: ploy, noteId: plain.id });
    expect(plainAfter.cards.map((c) => c.ord)).toEqual([0, 1]);
    expect(plainAfter.fields.add_production).toBe("y");
    expect((await getChatView(db, { userId: ploy, chatId })).turns[0].undoSkipped).toEqual([
      { label: "plain", reason: "studied_since" },
    ]);
  });

  it("undoes two changes of the same Note in one turn, but skips both once the User edited it", async () => {
    const deck = await createDeckPath(db, ploy, "English");
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "b" }, now });
    const run = async () => {
      const { turnId } = await newTurn();
      await assistantEditNotes(db, { userId: ploy, turnId, edits: [{ noteId: note.id, fields: { back: "B" } }], now });
      await assistantMoveNotes(db, { userId: ploy, turnId, noteIds: [note.id], deck: "English::Moved", now });
      return turnId;
    };

    const first = await run();
    expect(await undoTurn(db, { userId: ploy, turnId: first, now })).toEqual({ undone: 3, skipped: [] });
    expect(await noteRow(note.id)).toMatchObject({ deckId: deck.id, fields: { front: "a", back: "b" } });

    const second = await run();
    await updateNote(db, { userId: ploy, noteId: note.id, fields: { front: "a", back: "mine" }, now: later });
    const undo = await undoTurn(db, { userId: ploy, turnId: second, now: later });
    expect(undo.skipped.map((s) => s.reason)).toEqual(["edited_since", "not_empty", "edited_since"]);
    expect((await noteRow(note.id)).fields.back).toBe("mine");
  });
});

describe("assistantMoveNotes and assistantTagNotes", () => {
  it("moves and tags Notes, and Undo puts them back", async () => {
    const deck = await createDeckPath(db, ploy, "Japanese");
    const { note: a } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "猫", back: "แมว" }, tags: ["animals", "n5"], now });
    const { note: b } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "犬", back: "สุนัข" }, now });
    const { turnId } = await newTurn();

    const moved = await assistantMoveNotes(db, { userId: ploy, turnId, noteIds: [a.id, b.id], deck: "Japanese::N5::Animals", now });
    expect(moved.ok).toHaveLength(2);
    const tagged = await assistantTagNotes(db, { userId: ploy, turnId, noteIds: [a.id, b.id], add: ["Animals", "jlpt"], remove: ["N5"], now });
    expect(tagged.ok).toHaveLength(2);
    expect((await getNoteForEdit(db, { userId: ploy, noteId: a.id })).tags).toEqual(["animals", "jlpt"]);
    expect((await getNoteForEdit(db, { userId: ploy, noteId: b.id })).tags).toEqual(["animals", "jlpt"]);
    expect((await getNoteForEdit(db, { userId: ploy, noteId: a.id })).deckName).toBe("Japanese::N5::Animals");

    const deckBadName = await assistantMoveNotes(db, { userId: ploy, turnId, noteIds: [a.id], deck: "" });
    expect(deckBadName).toEqual({ ok: [], failed: [{ index: 0, error: "A Deck name cannot be empty" }] });

    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 6, skipped: [] });
    const aAfter = await getNoteForEdit(db, { userId: ploy, noteId: a.id });
    expect(aAfter).toMatchObject({ deckName: "Japanese", tags: ["animals", "n5"] });
    expect((await getNoteForEdit(db, { userId: ploy, noteId: b.id })).tags).toEqual([]);
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual(["Japanese"]);
  });
});

describe("assistantRenameDeck", () => {
  it("renames and moves a Deck, refuses a taken name, and Undo skips when the old name is taken since", async () => {
    await createDeckPath(db, ploy, "Japanese::Verbs");
    await createDeckPath(db, ploy, "Japanese::Nouns");
    const { turnId } = await newTurn();

    const conflict = await assistantRenameDeck(db, { userId: ploy, turnId, deck: "Japanese::Verbs", to: "japanese::nouns" });
    expect(conflict.failed).toEqual([{ index: 0, error: 'A Deck named "japanese::nouns" already exists there' }]);
    const intoItself = await assistantRenameDeck(db, { userId: ploy, turnId, deck: "Japanese", to: "Japanese::Verbs::Japanese" });
    expect(intoItself.failed).toHaveLength(1);

    const moved = await assistantRenameDeck(db, { userId: ploy, turnId, deck: "japanese::verbs", to: "Japanese::N5::Verbs" });
    expect(moved.ok).toEqual([{ targetId: expect.any(String), label: "Japanese::Verbs → Japanese::N5::Verbs" }]);
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual([
      "Japanese",
      "Japanese::N5",
      "Japanese::N5::Verbs",
      "Japanese::Nouns",
    ]);
    const [verbs] = await db.select().from(decks).where(eq(decks.id, moved.ok[0].targetId));
    expect(verbs.version).toBe(2);

    // The User makes a new "Japanese::Verbs" by hand: Undo can't take the name back.
    await createDeckPath(db, ploy, "Japanese::Verbs");
    const undo = await undoTurn(db, { userId: ploy, turnId, now: later });
    expect(undo.skipped).toEqual([
      { label: "Japanese::N5", reason: "not_empty" },
      { label: "Japanese::Verbs → Japanese::N5::Verbs", reason: "name_taken" },
    ]);
  });

  it("undoes a plain rename", async () => {
    await createDeckPath(db, ploy, "Old");
    const { turnId } = await newTurn();
    await assistantRenameDeck(db, { userId: ploy, turnId, deck: "Old", to: "New" });
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual(["New"]);
    expect(await undoTurn(db, { userId: ploy, turnId })).toEqual({ undone: 1, skipped: [] });
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual(["Old"]);
  });
});

describe("assistantRenameTag", () => {
  it("merges onto an existing Tag and Undo splits them again", async () => {
    const deck = await createDeckPath(db, ploy, "D");
    const add = (front: string, tagNames: string[]) =>
      createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front, back: "x" }, tags: tagNames, now });
    const { note: onlyFrom } = await add("1", ["food"]);
    const { note: both } = await add("2", ["food", "Cooking"]);
    const { note: onlyTo } = await add("3", ["Cooking"]);
    const { turnId } = await newTurn();

    const merged = await assistantRenameTag(db, { userId: ploy, turnId, from: "FOOD", to: "cooking" });
    expect(merged.ok).toEqual([{ targetId: expect.any(String), label: "food → Cooking" }]);
    expect(await listTagNames(db, ploy)).toEqual(["Cooking"]);
    const tagsOf = async (id: string) => (await getNoteForEdit(db, { userId: ploy, noteId: id })).tags;
    expect(await tagsOf(onlyFrom.id)).toEqual(["Cooking"]);
    expect((await noteRow(onlyFrom.id)).version).toBe(2);
    expect((await noteRow(onlyTo.id)).version).toBe(1);

    const [change] = await db.select().from(assistantChanges).where(eq(assistantChanges.kind, "rename_tag"));
    expect(change.before).toMatchObject({
      name: "food",
      merged: true,
      noteIds: expect.arrayContaining([onlyFrom.id, both.id]),
      noteIdsThatAlreadyHadTarget: [both.id],
    });

    expect(await undoTurn(db, { userId: ploy, turnId })).toEqual({ undone: 1, skipped: [] });
    expect(await tagsOf(onlyFrom.id)).toEqual(["food"]);
    expect(await tagsOf(both.id)).toEqual(["Cooking", "food"]);
    expect(await tagsOf(onlyTo.id)).toEqual(["Cooking"]);
  });

  it("renames a Tag, and Undo skips when the old name is taken since", async () => {
    const deck = await createDeckPath(db, ploy, "D");
    await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "1", back: "x" }, tags: ["verb"], now });
    const { turnId } = await newTurn();
    expect((await assistantRenameTag(db, { userId: ploy, turnId, from: "verb", to: "verbs" })).ok).toHaveLength(1);
    expect((await assistantRenameTag(db, { userId: ploy, turnId, from: "nope", to: "x" })).failed[0].error).toBe("Tag not found: nope");
    const [tag] = await db.select().from(tags);
    expect(tag).toMatchObject({ name: "verbs", version: 2 });

    await db.insert(tags).values({ userId: ploy, name: "Verb" });
    expect(await undoTurn(db, { userId: ploy, turnId })).toEqual({
      undone: 0,
      skipped: [{ label: "verb → verbs", reason: "name_taken" }],
    });
  });
});

describe("Suggestions", () => {
  it("saves delete Suggestions and accepts, rejects or marks them out of date", async () => {
    const english = await createDeckPath(db, ploy, "English::Old");
    const { note: keep } = await createNote(db, { userId: ploy, deckId: english.id, noteType: "basic", fields: { front: "keep", back: "x" }, tags: ["temp"], now });
    const { note: gone } = await createNote(db, { userId: ploy, deckId: english.id, noteType: "basic", fields: { front: "gone", back: "x" }, now });
    const other1 = await createDeckPath(db, ploy, "Scratch");
    await createNote(db, { userId: ploy, deckId: other1.id, noteType: "basic", fields: { front: "s", back: "x" }, now });
    const { chatId, turnId } = await newTurn();

    const result = await suggestDeletes(db, {
      userId: ploy,
      turnId,
      items: [
        { kind: "note", target: keep.id, reason: "duplicate" },
        { kind: "note", target: gone.id },
        { kind: "deck", target: "scratch" },
        { kind: "tag", target: "temp" },
        { kind: "deck", target: "Nope" },
      ],
    });
    expect(result.ok.map((r) => r.label)).toEqual(["keep", "gone", "Scratch (1 Note)", "temp"]);
    expect(result.failed).toEqual([{ index: 4, error: "Deck not found: Nope" }]);
    // Nothing is deleted yet.
    expect(await db.select().from(notes)).toHaveLength(3);

    const view = await getChatView(db, { userId: ploy, chatId });
    const [sKeep, sGone, sDeck, sTag] = view.turns[0].suggestions;
    expect(sKeep).toMatchObject({ kind: "delete_note", label: "keep", reason: "duplicate", status: "pending" });

    await expect(decideSuggestion(db, { userId: other, suggestionId: sGone.id, accept: true })).rejects.toThrow(NotFoundError);
    expect(await decideSuggestion(db, { userId: ploy, suggestionId: sGone.id, accept: true })).toEqual({ status: "accepted" });
    expect(await noteRow(gone.id)).toBeUndefined();
    await expect(decideSuggestion(db, { userId: ploy, suggestionId: sGone.id, accept: true })).rejects.toThrow();

    // The User edits the Note after the Suggestion was made: accepting no longer deletes it.
    await updateNote(db, { userId: ploy, noteId: keep.id, fields: { front: "keep!", back: "x" }, now: later });
    expect(await decideSuggestion(db, { userId: ploy, suggestionId: sKeep.id, accept: true })).toEqual({ status: "out_of_date" });
    expect(await noteRow(keep.id)).toBeDefined();

    expect(await decideSuggestion(db, { userId: ploy, suggestionId: sTag.id, accept: true })).toEqual({ status: "accepted" });
    expect(await listTagNames(db, ploy)).toEqual([]);
    expect((await noteRow(keep.id)).version).toBe(3);

    expect(await decideSuggestion(db, { userId: ploy, suggestionId: sDeck.id, accept: false })).toEqual({ status: "rejected" });
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toContain("Scratch");
  });

  it("marks a Deck Suggestion out of date when Notes were filed into it since, and deletes Subdecks when accepted", async () => {
    const sub = await createDeckPath(db, ploy, "Old::Sub");
    const { turnId } = await newTurn();
    const { ok } = await suggestDeletes(db, { userId: ploy, turnId, items: [{ kind: "deck", target: "Old" }] });
    expect(ok[0].label).toBe("Old (0 Notes)");
    const [s] = await db.select().from(suggestions);
    await createNote(db, { userId: ploy, deckId: sub.id, noteType: "basic", fields: { front: "new", back: "x" }, now });
    expect(await decideSuggestion(db, { userId: ploy, suggestionId: s.id, accept: true })).toEqual({ status: "out_of_date" });

    const again = await suggestDeletes(db, { userId: ploy, turnId, items: [{ kind: "deck", target: "Old" }] });
    expect(again.ok[0].label).toBe("Old (1 Note)");
    const pending = (await db.select().from(suggestions)).find((x) => x.status === "pending")!;
    expect(await decideSuggestion(db, { userId: ploy, suggestionId: pending.id, accept: true })).toEqual({ status: "accepted" });
    expect(await listDeckNames(db, ploy)).toEqual([]);
    expect(await db.select().from(notes)).toHaveLength(0);
  });

  it("still deletes a Deck whose Notes were deleted after it was suggested", async () => {
    const deck = await createDeckPath(db, ploy, "Old");
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "x" }, now });
    const { turnId } = await newTurn();
    await assistantDelete(db, { userId: ploy, turnId, items: [{ kind: "deck", target: "Old" }] });
    await assistantDelete(db, { userId: ploy, turnId, items: [{ kind: "note", target: note.id }] });
    expect(await decideAllSuggestions(db, { userId: ploy, turnId, accept: true })).toEqual({ accepted: 1, rejected: 0, out_of_date: 0 });
    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 2, skipped: [] });
    expect(await noteRow(note.id)).toBeDefined();
  });

  it("rejects the turn's pending Suggestions on Undo", async () => {
    const deck = await createDeckPath(db, ploy, "D");
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "b" }, now });
    const { chatId, turnId } = await newTurn();
    await suggestDeletes(db, { userId: ploy, turnId, items: [{ kind: "note", target: note.id }] });
    expect((await getChatView(db, { userId: ploy, chatId })).turns[0].canUndo).toBe(false);
    expect(await undoTurn(db, { userId: ploy, turnId })).toEqual({ undone: 0, skipped: [] });
    expect((await getChatView(db, { userId: ploy, chatId })).turns[0].suggestions[0].status).toBe("rejected");
  });
});

describe("assistantDelete", () => {
  it("deletes Notes at once, and Undo brings them back with Cards, Review Log, Tags and images", async () => {
    const deck = await createDeckPath(db, ploy, "English::TOEIC");
    const { note: invoice } = await createNote(db, {
      userId: ploy,
      deckId: deck.id,
      noteType: "basic_reversed",
      fields: { front: "invoice", back: "ใบแจ้งหนี้" },
      tags: ["toeic", "b1"],
      now,
    });
    const { note: keep } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "keep", back: "x" }, tags: ["toeic"], now });
    const [card] = await db.select().from(cards).where(eq(cards.noteId, invoice.id)).orderBy(cards.ord);
    await recordReview(db, { userId: ploy, now, cardId: card.id, rating: Rating.Good, scheduler });
    const [image] = await db
      .insert(media)
      .values({ userId: ploy, sha256: "abc", fileName: "a.png", mimeType: "image/png", size: 1, storagePath: "p/a.png" })
      .returning();
    await db.insert(noteMedia).values({ noteId: invoice.id, mediaId: image.id });
    const cardsBefore = await db.select().from(cards).where(eq(cards.noteId, invoice.id)).orderBy(cards.ord);
    const logsBefore = await db.select().from(reviewLogs);
    const noteBefore = await noteRow(invoice.id);

    const { chatId, turnId } = await newTurn(ploy, "Delete invoice word.");
    const result = await assistantDelete(db, {
      userId: ploy,
      turnId,
      items: [
        { kind: "note", target: invoice.id },
        { kind: "note", target: "00000000-0000-4000-8000-0000000000ff" },
        { kind: "tag", target: "B1" },
      ],
      now: later,
    });
    expect(result).toEqual({
      ok: [
        { targetId: invoice.id, label: "invoice" },
        { targetId: expect.any(String), label: "b1" },
      ],
      failed: [{ index: 1, error: "Note not found" }],
    });
    expect(await noteRow(invoice.id)).toBeUndefined();
    expect(await db.select().from(reviewLogs)).toHaveLength(0);
    expect(await listTagNames(db, ploy)).toEqual(["toeic"]);
    const view = (await getChatView(db, { userId: ploy, chatId })).turns[0];
    expect(view.changes.map((g) => g.kind)).toEqual(["delete_note", "delete_tag"]);
    expect(view.canUndo).toBe(true);

    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 2, skipped: [] });
    expect(await noteRow(invoice.id)).toEqual(noteBefore);
    expect(await db.select().from(cards).where(eq(cards.noteId, invoice.id)).orderBy(cards.ord)).toEqual(cardsBefore);
    expect(await db.select().from(reviewLogs)).toEqual(logsBefore);
    expect((await getNoteForEdit(db, { userId: ploy, noteId: invoice.id })).tags.sort()).toEqual(["b1", "toeic"]);
    expect(await db.select().from(noteMedia)).toEqual([{ noteId: invoice.id, mediaId: image.id }]);
    expect((await noteRow(keep.id)).version).toBe(1);
  });

  it("brings a deleted Note back after an edit in the same request, but not into a Deck deleted by hand since", async () => {
    const deck = await createDeckPath(db, ploy, "Temp");
    const { note: a } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "x" }, now });
    const { turnId } = await newTurn();
    await assistantEditNotes(db, { userId: ploy, turnId, edits: [{ noteId: a.id, fields: { back: "edited" } }], now });
    await assistantDelete(db, { userId: ploy, turnId, items: [{ kind: "note", target: a.id }], now });
    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 2, skipped: [] });
    expect((await noteRow(a.id)).fields).toEqual({ front: "a", back: "x" });

    const { note: b } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "b", back: "x" }, now });
    const second = await newTurn();
    await assistantDelete(db, { userId: ploy, turnId: second.turnId, items: [{ kind: "note", target: b.id }], now });
    await db.delete(decks).where(eq(decks.id, deck.id));
    expect(await undoTurn(db, { userId: ploy, turnId: second.turnId, now: later })).toEqual({
      undone: 0,
      skipped: [{ label: "b", reason: "gone" }],
    });
  });

  it("only asks for a whole Deck, and for anything in a Chat that has had a Source attached", async () => {
    const deck = await createDeckPath(db, ploy, "Scratch");
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "s", back: "x" }, tags: ["t"], now });
    const plain = await newTurn();
    const asked = await assistantDelete(db, { userId: ploy, turnId: plain.turnId, items: [{ kind: "deck", target: "scratch", reason: "empty soon" }] });
    expect(asked.ok).toEqual([{ targetId: deck.id, label: "Scratch (1 Note)", asked: true }]);

    const chat = await createChat(db, { userId: ploy, now });
    const { turnId } = await startTurn(db, {
      userId: ploy,
      chatId: chat.id,
      text: "make cards from this",
      source: { kind: "pdf", name: "list.pdf", pages: 2 },
      now,
    });
    const fromFile = await assistantDelete(db, {
      userId: ploy,
      turnId,
      items: [
        { kind: "note", target: note.id },
        { kind: "tag", target: "t" },
      ],
    });
    expect(fromFile.ok.every((x) => x.asked)).toBe(true);
    expect(await noteRow(note.id)).toBeDefined();
    expect(await listTagNames(db, ploy)).toEqual(["t"]);

    // The next request of that Chat, with no file of its own ("ok, go ahead"), still only asks.
    await finishTurn(db, { userId: ploy, turnId, status: "done" });
    const next = await startTurn(db, { userId: ploy, chatId: chat.id, text: "ok, go ahead", now: later });
    const later1 = await assistantDelete(db, { userId: ploy, turnId: next.turnId, items: [{ kind: "note", target: note.id }] });
    expect(later1.ok[0].asked).toBe(true);
    expect(await noteRow(note.id)).toBeDefined();
  });

  it("asks for Notes past the first 200 in one request", async () => {
    const { turnId } = await newTurn();
    const made = await assistantCreateNotes(db, {
      userId: ploy,
      turnId,
      notes: Array.from({ length: 201 }, (_, i) => ({ deck: "Many", noteType: "basic" as const, fields: { front: `n${i}`, back: "x" } })),
      now,
    });
    const del = await newTurn();
    const result = await assistantDelete(db, {
      userId: ploy,
      turnId: del.turnId,
      items: made.ok.map((n) => ({ kind: "note" as const, target: n.targetId })),
    });
    expect(result.ok.filter((x) => !x.asked)).toHaveLength(200);
    expect(result.ok.filter((x) => x.asked)).toHaveLength(1);
  });

  it("skips undoing a Deck delete when a Deck with that name in another case was made since", async () => {
    await createDeckPath(db, ploy, "TOEIC");
    const { turnId } = await newTurn();
    await suggestDeletes(db, { userId: ploy, turnId, items: [{ kind: "deck", target: "TOEIC" }] });
    await decideAllSuggestions(db, { userId: ploy, turnId, accept: true });
    await createDeckPath(db, ploy, "toeic");
    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({
      undone: 0,
      skipped: [{ label: "TOEIC (0 Notes)", reason: "name_taken" }],
    });
    expect((await listDeckNames(db, ploy)).map((d) => d.fullName)).toEqual(["toeic"]);
  });

  it("Delete all decides every pending Suggestion, and the request's Undo brings back a deleted Deck with its Notes", async () => {
    const sub = await createDeckPath(db, ploy, "Old::Sub");
    const old = (await db.select().from(decks).where(eq(decks.name, "Old")))[0];
    const { note } = await createNote(db, { userId: ploy, deckId: sub.id, noteType: "basic", fields: { front: "n", back: "x" }, now });
    const [card] = await db.select().from(cards).where(eq(cards.noteId, note.id));
    await recordReview(db, { userId: ploy, now, cardId: card.id, rating: Rating.Again, scheduler });
    const token = await shareDeck(db, { userId: ploy, deckId: old.id });
    const decksBefore = await db.select().from(decks);

    const { turnId } = await newTurn();
    await suggestDeletes(db, {
      userId: ploy,
      turnId,
      items: [
        { kind: "deck", target: "Old" },
        // Goes with its Deck first, so by its turn it is simply done.
        { kind: "note", target: note.id },
      ],
    });
    await expect(decideAllSuggestions(db, { userId: other, turnId, accept: true })).rejects.toThrow(NotFoundError);
    expect(await decideAllSuggestions(db, { userId: ploy, turnId, accept: true })).toEqual({ accepted: 2, rejected: 0, out_of_date: 0 });
    expect(await db.select().from(decks)).toHaveLength(0);
    expect(await db.select().from(reviewLogs)).toHaveLength(0);
    // One change for the whole Deck, Notes included.
    expect((await db.select().from(assistantChanges)).map((c) => [c.kind, c.label])).toEqual([["delete_deck", "Old (1 Note)"]]);

    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 1, skipped: [] });
    expect((await db.select().from(decks)).sort((a, b) => a.name.localeCompare(b.name))).toEqual(
      decksBefore.sort((a, b) => a.name.localeCompare(b.name))
    );
    expect(await noteRow(note.id)).toBeDefined();
    expect(await db.select().from(reviewLogs)).toHaveLength(1);
    expect((await db.select().from(shareLinks))[0].token).toBe(token);
  });

  it("Keep all rejects them, and Undo skips a deleted Tag whose name was taken since", async () => {
    const deck = await createDeckPath(db, ploy, "D");
    const { note } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "x" }, tags: ["old"], now });
    const first = await newTurn();
    await suggestDeletes(db, { userId: ploy, turnId: first.turnId, items: [{ kind: "note", target: note.id }] });
    expect(await decideAllSuggestions(db, { userId: ploy, turnId: first.turnId, accept: false })).toEqual({ accepted: 0, rejected: 1, out_of_date: 0 });

    const { turnId } = await newTurn();
    await assistantDelete(db, { userId: ploy, turnId, items: [{ kind: "tag", target: "old" }], now });
    await updateNote(db, { userId: ploy, noteId: note.id, tags: ["OLD"], now: later });
    expect(await undoTurn(db, { userId: ploy, turnId, now: later })).toEqual({ undone: 0, skipped: [{ label: "old", reason: "name_taken" }] });
  });
});

describe("versions", () => {
  it("bumps a Note's version on every hand edit, but not when a Review tags it 'leech'", async () => {
    const deck = await createDeckPath(db, ploy, "D");
    const {
      note,
      cards: [card],
    } = await createNote(db, { userId: ploy, deckId: deck.id, noteType: "basic", fields: { front: "a", back: "b" }, now });
    expect(note.version).toBe(1);
    await updateNote(db, { userId: ploy, noteId: note.id, deckId: deck.id, fields: { front: "a", back: "c" }, now });
    await updateNote(db, { userId: ploy, noteId: note.id, tags: ["x"], now });
    expect((await noteRow(note.id)).version).toBe(3);

    await db.update(cards).set({ state: CardState.Review, lapses: 7, reps: 20, stability: 2, difficulty: 8, due: now, lastReview: new Date("2026-09-29T03:00:00Z"), scheduledDays: 2 }).where(eq(cards.id, card.id));
    const { becameLeech } = await recordReview(db, { userId: ploy, now, cardId: card.id, rating: Rating.Again, scheduler });
    expect(becameLeech).toBe(true);
    expect((await noteRow(note.id)).version).toBe(3);
  });
});

describe("read tools", () => {
  it("returns the Deck tree with Note and Leech counts, searches Notes and reads them in full", async () => {
    const n5 = await createDeckPath(db, ploy, "Japanese::N5");
    const top = await createDeckPath(db, ploy, "Japanese");
    const { note: cat, cards: [catCard] } = await createNote(db, { userId: ploy, deckId: n5.id, noteType: "basic", fields: { front: "<b>猫</b>", back: "cat 100%" }, tags: ["animals"], now });
    await createNote(db, { userId: ploy, deckId: top.id, noteType: "basic_reversed", fields: { front: "犬", back: "dog" }, now });
    await createNote(db, { userId: ploy, deckId: n5.id, noteType: "vocabulary", fields: { word: "fabulous", meaning: "<i>great</i>", add_production: "y" }, now });
    await db.update(cards).set({ state: CardState.Review, lapses: 7, reps: 20, stability: 2, difficulty: 8, due: now, lastReview: new Date("2026-09-29T03:00:00Z"), scheduledDays: 2 }).where(eq(cards.id, catCard.id));
    await recordReview(db, { userId: ploy, now, cardId: catCard.id, rating: Rating.Again, scheduler });

    const tree = await assistantDeckTree(db, { userId: ploy, timeZone, now });
    expect(tree).toEqual([
      { fullName: "Japanese", noteCount: 3, new: 4, due: 0, leeches: 1 },
      { fullName: "Japanese::N5", noteCount: 2, new: 2, due: 0, leeches: 1 },
    ]);
    expect((await getDeckTree(db, { userId: ploy, timeZone, now }))[0].deck.counts.new).toBe(4);

    const all = await assistantSearchNotes(db, { userId: ploy });
    expect(all.total).toBe(3);
    expect((await assistantSearchNotes(db, { userId: ploy, query: "GREAT" })).notes.map((n) => n.fields.word)).toEqual(["fabulous"]);
    // HTML tags and the Production tick don't match, and % is taken literally.
    expect((await assistantSearchNotes(db, { userId: ploy, query: "<b>" })).total).toBe(0);
    expect((await assistantSearchNotes(db, { userId: ploy, query: "y" })).total).toBe(0);
    expect((await assistantSearchNotes(db, { userId: ploy, query: "0%" })).total).toBe(1);
    expect((await assistantSearchNotes(db, { userId: ploy, deck: "japanese::n5" })).total).toBe(2);
    expect((await assistantSearchNotes(db, { userId: ploy, tag: "ANIMALS" })).total).toBe(1);
    expect((await assistantSearchNotes(db, { userId: ploy, noteType: "basic_reversed" })).total).toBe(1);
    const leeches = await assistantSearchNotes(db, { userId: ploy, leechOnly: true });
    expect(leeches.notes).toEqual([
      { id: cat.id, deck: "Japanese::N5", noteType: "basic", fields: { front: "猫", back: "cat 100%" }, tags: ["animals", "leech"], lapses: 8, isLeech: true },
    ]);
    const page = await assistantSearchNotes(db, { userId: ploy, limit: 2, offset: 2 });
    expect(page).toMatchObject({ total: 3 });
    expect(page.notes).toHaveLength(1);
    await expect(assistantSearchNotes(db, { userId: ploy, deck: "Nope" })).rejects.toThrow(NotFoundError);

    const got = await assistantGetNotes(db, { userId: ploy, ids: [cat.id, "bad-id", cat.id] });
    expect(got.notes).toEqual([
      { id: cat.id, deck: "Japanese::N5", noteType: "basic", fields: { front: "<b>猫</b>", back: "cat 100%" }, tags: ["animals", "leech"], version: 1 },
    ]);
    expect(got.notFound).toEqual(["bad-id"]);
  });
});
