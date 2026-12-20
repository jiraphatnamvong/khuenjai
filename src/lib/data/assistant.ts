/**
 * Data for the Assistant (ADR 0006): Chats and their transcript, the Usage
 * Limit, the write tools that change Notes, Decks and Tags directly (each
 * change recorded for Undo), deletes with their snapshots and Suggestions, Undo, and the compact reads
 * the model's read tools return. Every function takes the User's id from the
 * login session and scopes every query by it.
 */
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db";
import {
  assistantChanges,
  assistantUsage,
  cards,
  CHANGE_KINDS,
  chatMessages,
  chats,
  chatTurns,
  decks,
  media,
  noteMedia,
  notes,
  noteTags,
  reviewLogs,
  shareLinks,
  suggestions,
  SUGGESTION_KINDS,
  SUGGESTION_STATUSES,
  tags,
  TURN_STATUSES,
  type TurnSource,
} from "@/db/schema";
import {
  buildFullNames,
  DECK_NAME_SEPARATOR,
  DeckNameError,
  deckAndSubdeckIds,
  fieldsOf,
  fieldText,
  firstField,
  ADD_PRODUCTION,
  isNoteType,
  LEECH_TAG,
  normalizeTagName,
  normalizeTagNames,
  parseDeckName,
  wantsProduction,
  type DeckTreeNode,
  type NoteFields,
  type NoteType,
} from "@/lib/core";
import { DeckConflictError, deleteDeck, ensureDeckPath, getDeckTree, renameDeck, type DeckWithCounts } from "./decks";
import { createNote, deleteNote, MissingFieldsError, NotFoundError, updateNote } from "./notes";
import { bumpNoteVersions, deleteTag, renameTag, TagNameError } from "./tags";

export type ChangeKind = (typeof CHANGE_KINDS)[number];
export type SkipReason = "edited_since" | "studied_since" | "not_empty" | "name_taken" | "gone";
export type TurnStatus = (typeof TURN_STATUSES)[number];
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

/** What a write tool did: the items it changed, and the ones it refused with a reason the model can act on. */
/** `asked`: became a Suggestion for the User to accept, not done yet. */
export type WriteResult = {
  ok: { targetId: string; label: string; asked?: true }[];
  failed: { index: number; error: string }[];
};

/** The Assistant tried to write into a turn the User has already undone. */
export class TurnUndoneError extends Error {}

/** An item the Assistant asked for that can't be done, with a short reason for the model. */
class ItemError extends Error {}

const LABEL_MAX = 80;
const CHAT_TITLE_MAX = 80;
const SEARCH_FIELD_MAX = 200;
const MAX_IDS = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids come from the model or the browser: anything that isn't a UUID is simply not found. */
function isUuid(id: unknown): id is string {
  return typeof id === "string" && UUID.test(id);
}

/** Cuts text to `max` characters (whole characters, so Thai and emoji stay intact). */
function cut(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join("")}…`;
}

function noteLabel(noteType: NoteType, fields: NoteFields): string {
  return cut(fieldText(fields[firstField(noteType)]), LABEL_MAX);
}

// ---------------------------------------------------------------------------
// Chats and the transcript
// ---------------------------------------------------------------------------

async function lockChat(db: Db, userId: string, chatId: string) {
  if (!isUuid(chatId)) throw new NotFoundError("Chat not found.");
  const [chat] = await db
    .select()
    .from(chats)
    .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
    .for("update");
  if (!chat) throw new NotFoundError("Chat not found.");
  return chat;
}

async function getChat(db: Db, userId: string, chatId: string) {
  if (!isUuid(chatId)) throw new NotFoundError("Chat not found.");
  const [chat] = await db
    .select()
    .from(chats)
    .where(and(eq(chats.id, chatId), eq(chats.userId, userId)));
  if (!chat) throw new NotFoundError("Chat not found.");
  return chat;
}

export async function createChat(db: Db, { userId, now = new Date() }: { userId: string; now?: Date }): Promise<{ id: string }> {
  const [chat] = await db.insert(chats).values({ userId, createdAt: now, updatedAt: now }).returning({ id: chats.id });
  return chat;
}

/**
 * The User's Chats, the most recently used first. `undoableDeletes` counts the
 * Chat's deletes that Undo could still bring back (what deleting the Chat
 * would make permanent); same rule as `undoableDeletes()` in turn-notes.ts.
 */
export async function listChats(
  db: Db,
  userId: string
): Promise<{ id: string; title: string | null; updatedAt: Date; undoableDeletes: number }[]> {
  return db
    .select({
      id: chats.id,
      title: chats.title,
      updatedAt: chats.updatedAt,
      // Written out in SQL: Drizzle leaves the table prefix off `${chats.id}` here, which would read as ct.id.
      undoableDeletes: sql<number>`(
        select count(*)::int from assistant_changes ac
        inner join chat_turns ct on ct.id = ac.turn_id
        where ct.chat_id = chats.id
          and ct.undone_at is null
          and ac.undone_at is null
          and ac.kind in ('delete_note', 'delete_deck', 'delete_tag')
      )`,
    })
    .from(chats)
    .where(eq(chats.userId, userId))
    .orderBy(desc(chats.updatedAt), desc(chats.createdAt));
}

/** Names a Chat (trimmed, at most 80 characters; empty clears it). */
export async function setChatTitle(db: Db, { userId, chatId, title }: { userId: string; chatId: string; title: string }) {
  if (!isUuid(chatId)) throw new NotFoundError("Chat not found.");
  const trimmed = Array.from(title.trim()).slice(0, CHAT_TITLE_MAX).join("").trim();
  const updated = await db
    .update(chats)
    .set({ title: trimmed === "" ? null : trimmed })
    .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
    .returning({ id: chats.id });
  if (updated.length === 0) throw new NotFoundError("Chat not found.");
}

async function insertMessage(
  db: Db,
  values: Omit<typeof chatMessages.$inferInsert, "seq">
): Promise<void> {
  const [{ last }] = await db
    .select({ last: sql<number>`coalesce(max(${chatMessages.seq}), 0)`.mapWith(Number) })
    .from(chatMessages)
    .where(eq(chatMessages.chatId, values.chatId));
  await db.insert(chatMessages).values({ ...values, seq: last + 1 });
}

/** The reply stored for a request that never got one, hidden from the Chat view. */
export const NO_REPLY_TEXT = "(No reply was saved for this request.)";

async function hasReply(db: Db, turnId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(and(eq(chatMessages.turnId, turnId), eq(chatMessages.role, "assistant")))
    .limit(1);
  return row !== undefined;
}

/**
 * If the Chat's last request never got a reply (it failed before the first
 * answer, or a Claude Code request was never finished), stores NO_REPLY_TEXT
 * as its reply. Otherwise the API would merge that request with the next one
 * and might carry it out again.
 */
async function closeUnanswered(db: Db, userId: string, chatId: string) {
  const [last] = await db
    .select({ turnId: chatMessages.turnId, role: chatMessages.role })
    .from(chatMessages)
    .where(eq(chatMessages.chatId, chatId))
    .orderBy(desc(chatMessages.seq))
    .limit(1);
  if (last?.role !== "user" || (await hasReply(db, last.turnId))) return;
  await insertMessage(db, {
    chatId,
    turnId: last.turnId,
    userId,
    role: "assistant",
    content: [{ type: "text", text: NO_REPLY_TEXT }],
  });
  await db
    .update(chatTurns)
    .set({ status: "error" })
    .where(and(eq(chatTurns.id, last.turnId), eq(chatTurns.status, "running")));
}

/** A Claude Code request that was already answered, finished or undone. */
export class TurnClosedError extends Error {}

/**
 * Checks that a Claude Code request (scripts/assistant.ts) is still open:
 * running, never answered, not undone. A wrong turn ID, such as one of the
 * app's own requests, is refused before anything is written to it.
 */
export async function assertOpenTurn(db: Db, { userId, turnId }: { userId: string; turnId: string }): Promise<void> {
  const turn = await lockTurn(db, userId, turnId);
  if (turn.status !== "running" || turn.undoneAt !== null || (await hasReply(db, turnId))) {
    throw new TurnClosedError("This request is already finished.");
  }
}

/** Ends a Claude Code request: its recap becomes the reply, in one step with the check. */
export async function finishOpenTurn(
  db: Db,
  { userId, turnId, text, status }: { userId: string; turnId: string; text: string; status: "done" | "error" }
): Promise<{ chatId: string }> {
  if (!isUuid(turnId)) throw new NotFoundError("Turn not found.");
  return db.transaction(async (tx) => {
    // The Chat first, then the turn: the same order as startTurn.
    const [turn] = await tx
      .select({ chatId: chatTurns.chatId })
      .from(chatTurns)
      .where(and(eq(chatTurns.id, turnId), eq(chatTurns.userId, userId)));
    if (!turn) throw new NotFoundError("Turn not found.");
    await lockChat(tx, userId, turn.chatId);
    await assertOpenTurn(tx, { userId, turnId });
    await tx.update(chatTurns).set({ status }).where(eq(chatTurns.id, turnId));
    await insertMessage(tx, {
      chatId: turn.chatId,
      turnId,
      userId,
      role: "assistant",
      content: [{ type: "text", text }],
      model: "claude-code",
    });
    return { chatId: turn.chatId };
  });
}

/**
 * Deletes a Chat the User chose to delete: its messages, changes, Undo and
 * any waiting Suggestions go with it; the Notes it made stay.
 */
export async function deleteChat(db: Db, { userId, chatId }: { userId: string; chatId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await lockChat(tx, userId, chatId);
    await tx.delete(chats).where(and(eq(chats.id, chatId), eq(chats.userId, userId)));
  });
}

/**
 * Deletes the Chat a Claude Code request belongs to (its messages, changes and
 * Undo go with it); the Notes it saved stay. Refused while a delete Suggestion
 * is waiting, since that Suggestion would vanish unseen.
 */
export async function forgetChatOfTurn(db: Db, { userId, turnId }: { userId: string; turnId: string }): Promise<void> {
  if (!isUuid(turnId)) throw new NotFoundError("Turn not found.");
  await db.transaction(async (tx) => {
    const [turn] = await tx
      .select({ chatId: chatTurns.chatId })
      .from(chatTurns)
      .where(and(eq(chatTurns.id, turnId), eq(chatTurns.userId, userId)));
    if (!turn) throw new NotFoundError("Turn not found.");
    await lockChat(tx, userId, turn.chatId);
    const [waiting] = await tx
      .select({ id: suggestions.id })
      .from(suggestions)
      .innerJoin(chatTurns, eq(chatTurns.id, suggestions.turnId))
      .where(and(eq(chatTurns.chatId, turn.chatId), eq(suggestions.status, "pending")))
      .limit(1);
    if (waiting) throw new TurnClosedError("This Chat has a delete Suggestion waiting; keep it.");
    await tx.delete(chats).where(and(eq(chats.id, turn.chatId), eq(chats.userId, userId)));
  });
}

/**
 * Starts one User request: a running turn, with the User's message appended
 * to the transcript. Changes, Suggestions and Undo all belong to the turn.
 */
export async function startTurn(
  db: Db,
  {
    userId,
    chatId,
    text,
    source = null,
    now = new Date(),
  }: { userId: string; chatId: string; text: string; source?: TurnSource | null; now?: Date }
): Promise<{ turnId: string }> {
  return db.transaction(async (tx) => {
    await lockChat(tx, userId, chatId);
    await closeUnanswered(tx, userId, chatId);
    const [turn] = await tx
      .insert(chatTurns)
      .values({ chatId, userId, source, createdAt: now })
      .returning({ id: chatTurns.id });
    await insertMessage(tx, {
      chatId,
      turnId: turn.id,
      userId,
      role: "user",
      content: [{ type: "text", text }],
      createdAt: now,
    });
    await tx.update(chats).set({ updatedAt: now }).where(eq(chats.id, chatId));
    return { turnId: turn.id };
  });
}

/**
 * Appends one message to the transcript, its content blocks stored exactly as
 * given. The transcript is append-only: the Claude API refuses edited history.
 */
export async function appendMessage(
  db: Db,
  {
    userId,
    chatId,
    turnId,
    role,
    content,
    model,
    usage,
  }: {
    userId: string;
    chatId: string;
    turnId: string;
    role: "user" | "assistant";
    content: unknown[];
    model?: string;
    usage?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  }
): Promise<void> {
  await db.transaction(async (tx) => {
    // Locking the Chat keeps `seq` in order when two appends race.
    await lockChat(tx, userId, chatId);
    if (!isUuid(turnId)) throw new NotFoundError("Turn not found.");
    const [turn] = await tx
      .select({ id: chatTurns.id })
      .from(chatTurns)
      .where(and(eq(chatTurns.id, turnId), eq(chatTurns.chatId, chatId), eq(chatTurns.userId, userId)));
    if (!turn) throw new NotFoundError("Turn not found.");
    await insertMessage(tx, {
      chatId,
      turnId,
      userId,
      role,
      content,
      model: model ?? null,
      inputTokens: usage?.input ?? 0,
      outputTokens: usage?.output ?? 0,
      cacheReadTokens: usage?.cacheRead ?? 0,
      cacheWriteTokens: usage?.cacheWrite ?? 0,
    });
  });
}

/** The whole transcript in order, content exactly as stored, ready to send to the Claude API. */
export async function getTranscript(
  db: Db,
  { userId, chatId }: { userId: string; chatId: string }
): Promise<{ role: "user" | "assistant"; content: unknown[] }[]> {
  await getChat(db, userId, chatId);
  return db
    .select({ role: chatMessages.role, content: chatMessages.content })
    .from(chatMessages)
    .where(and(eq(chatMessages.chatId, chatId), eq(chatMessages.userId, userId)))
    .orderBy(asc(chatMessages.seq));
}

export async function finishTurn(
  db: Db,
  { userId, turnId, status }: { userId: string; turnId: string; status: "done" | "error" }
): Promise<void> {
  if (!isUuid(turnId)) throw new NotFoundError("Turn not found.");
  const updated = await db
    .update(chatTurns)
    .set({ status })
    .where(and(eq(chatTurns.id, turnId), eq(chatTurns.userId, userId)))
    .returning({ id: chatTurns.id });
  if (updated.length === 0) throw new NotFoundError("Turn not found.");
}

export type ChangeGroup = { kind: ChangeKind; items: { targetId: string; label: string; undone: boolean }[] };
export type SuggestionView = {
  id: string;
  kind: SuggestionKind;
  /** The Note, Deck or Tag it would delete. */
  targetId: string;
  label: string;
  reason: string | null;
  status: SuggestionStatus;
};
export type TurnView = {
  id: string;
  status: TurnStatus;
  createdAt: Date;
  undoneAt: Date | null;
  /** The Source attached to the request, by name only. */
  source: TurnSource | null;
  /** The turn's first User text block. */
  userText: string;
  /** Every Assistant text block of the turn, in order, joined by a blank line. */
  replyText: string;
  changes: ChangeGroup[];
  suggestions: SuggestionView[];
  /** Not undone yet, and at least one change is still in place. */
  canUndo: boolean;
  /** What Undo left in place, and why. */
  undoSkipped: { label: string; reason: SkipReason }[];
};
export type ChatView = { id: string; title: string | null; turns: TurnView[] };

type Block = { type?: unknown; text?: unknown };

function textBlocks(content: unknown[]): string[] {
  return content
    .filter((b): b is Block => typeof b === "object" && b !== null)
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string);
}

/** A Chat as the UI shows it: per turn, the User's text, the reply, the changes made, and Suggestions. */
export async function getChatView(db: Db, { userId, chatId }: { userId: string; chatId: string }): Promise<ChatView> {
  const chat = await getChat(db, userId, chatId);
  const [turnRows, messageRows] = await Promise.all([
    db
      .select()
      .from(chatTurns)
      .where(and(eq(chatTurns.chatId, chatId), eq(chatTurns.userId, userId))),
    db
      .select({ turnId: chatMessages.turnId, seq: chatMessages.seq, role: chatMessages.role, content: chatMessages.content })
      .from(chatMessages)
      .where(and(eq(chatMessages.chatId, chatId), eq(chatMessages.userId, userId)))
      .orderBy(asc(chatMessages.seq)),
  ]);
  const turnIds = turnRows.map((t) => t.id);
  const [changeRows, suggestionRows] =
    turnIds.length === 0
      ? [[], []]
      : await Promise.all([
          // Not `before`: it holds whole deleted Notes and Decks, and the view never needs it.
          db
            .select({
              turnId: assistantChanges.turnId,
              kind: assistantChanges.kind,
              targetId: assistantChanges.targetId,
              label: assistantChanges.label,
              undoneAt: assistantChanges.undoneAt,
              skippedReason: assistantChanges.skippedReason,
            })
            .from(assistantChanges)
            .where(and(inArray(assistantChanges.turnId, turnIds), eq(assistantChanges.userId, userId)))
            .orderBy(asc(assistantChanges.seq)),
          db
            .select()
            .from(suggestions)
            .where(and(inArray(suggestions.turnId, turnIds), eq(suggestions.userId, userId)))
            .orderBy(asc(suggestions.createdAt), asc(suggestions.id)),
        ]);

  const firstSeq = new Map<string, number>();
  for (const m of messageRows) if (!firstSeq.has(m.turnId)) firstSeq.set(m.turnId, m.seq);
  const ordered = [...turnRows].sort(
    (a, b) =>
      (firstSeq.get(a.id) ?? Infinity) - (firstSeq.get(b.id) ?? Infinity) || a.createdAt.getTime() - b.createdAt.getTime()
  );

  const turns = ordered.map((turn): TurnView => {
    const messages = messageRows.filter((m) => m.turnId === turn.id);
    const firstUser = messages.find((m) => m.role === "user");
    const changes = changeRows.filter((c) => c.turnId === turn.id);
    const groups: ChangeGroup[] = [];
    for (const c of changes) {
      let group = groups.find((g) => g.kind === c.kind);
      if (!group) groups.push((group = { kind: c.kind, items: [] }));
      group.items.push({ targetId: c.targetId, label: c.label, undone: c.undoneAt !== null });
    }
    return {
      id: turn.id,
      status: turn.status,
      createdAt: turn.createdAt,
      undoneAt: turn.undoneAt,
      source: turn.source ?? null,
      userText: firstUser ? (textBlocks(firstUser.content)[0] ?? "") : "",
      replyText: messages
        .filter((m) => m.role === "assistant")
        .flatMap((m) => textBlocks(m.content))
        .filter((text) => text !== NO_REPLY_TEXT)
        .join("\n\n"),
      changes: groups,
      suggestions: suggestionRows
        .filter((s) => s.turnId === turn.id)
        .map((s) => ({ id: s.id, kind: s.kind, targetId: s.targetId, label: s.label, reason: s.reason, status: s.status })),
      canUndo: turn.undoneAt === null && changes.some((c) => c.undoneAt === null),
      undoSkipped: changes
        .filter((c) => c.skippedReason !== null)
        .map((c) => ({ label: c.label, reason: c.skippedReason as SkipReason })),
    };
  });

  return { id: chat.id, title: chat.title, turns };
}

// ---------------------------------------------------------------------------
// Usage Limit
// ---------------------------------------------------------------------------

/**
 * Counts one Assistant request against the User's Usage Limit for `day`
 * (from usageDay()). One atomic statement: two requests at once can never
 * both take the last one. `ok` is false when the limit is already reached.
 */
export async function claimUsage(
  db: Db,
  { userId, day, limit }: { userId: string; day: string; limit: number }
): Promise<{ ok: boolean; used: number }> {
  if (limit <= 0) return { ok: false, used: await getUsage(db, { userId, day }) };
  const [claimed] = await db
    .insert(assistantUsage)
    .values({ userId, day, requests: 1 })
    .onConflictDoUpdate({
      target: [assistantUsage.userId, assistantUsage.day],
      set: { requests: sql`${assistantUsage.requests} + 1` },
      setWhere: sql`${assistantUsage.requests} < ${limit}`,
    })
    .returning({ requests: assistantUsage.requests });
  if (claimed) return { ok: true, used: claimed.requests };
  return { ok: false, used: await getUsage(db, { userId, day }) };
}

/** Adds a request's tokens to the day's total, so the Admin can see the spend. */
export async function addUsageTokens(
  db: Db,
  { userId, day, input, output }: { userId: string; day: string; input: number; output: number }
): Promise<void> {
  await db
    .insert(assistantUsage)
    .values({ userId, day, inputTokens: input, outputTokens: output })
    .onConflictDoUpdate({
      target: [assistantUsage.userId, assistantUsage.day],
      set: {
        inputTokens: sql`${assistantUsage.inputTokens} + ${input}`,
        outputTokens: sql`${assistantUsage.outputTokens} + ${output}`,
      },
    });
}

/** How many requests the User has made on `day`. */
export async function getUsage(db: Db, { userId, day }: { userId: string; day: string }): Promise<number> {
  const [row] = await db
    .select({ requests: assistantUsage.requests })
    .from(assistantUsage)
    .where(and(eq(assistantUsage.userId, userId), eq(assistantUsage.day, day)));
  return row?.requests ?? 0;
}

// ---------------------------------------------------------------------------
// Assistant writes
// ---------------------------------------------------------------------------

type ChangeRecord = {
  kind: ChangeKind;
  targetId: string;
  label: string;
  before: unknown;
  beforeVersion: number | null;
  afterVersion: number | null;
};

/** Records changes of one turn, numbering them in order. */
type Recorder = (db: Db, change: ChangeRecord) => Promise<void>;

/** Locks the turn (so writes, Undo and their numbering never interleave) and checks it is the User's and not undone. */
async function lockTurn(db: Db, userId: string, turnId: string) {
  if (!isUuid(turnId)) throw new NotFoundError("Turn not found.");
  const [turn] = await db
    .select()
    .from(chatTurns)
    .where(and(eq(chatTurns.id, turnId), eq(chatTurns.userId, userId)))
    .for("update");
  if (!turn) throw new NotFoundError("Turn not found.");
  return turn;
}

async function recorderFor(db: Db, userId: string, turnId: string): Promise<Recorder> {
  const [{ last }] = await db
    .select({ last: sql<number>`coalesce(max(${assistantChanges.seq}), 0)`.mapWith(Number) })
    .from(assistantChanges)
    .where(eq(assistantChanges.turnId, turnId));
  let seq = last;
  return async (sp, change) => {
    seq += 1;
    await sp.insert(assistantChanges).values({ ...change, turnId, userId, seq });
  };
}

/** The short reason for the model when an item fails, or null for a real bug (which is thrown). */
function itemError(error: unknown): string | null {
  if (error instanceof MissingFieldsError) return `missing fields: ${error.fields.join(", ")}`;
  if (
    error instanceof ItemError ||
    error instanceof NotFoundError ||
    error instanceof DeckNameError ||
    error instanceof DeckConflictError ||
    error instanceof TagNameError
  ) {
    return error.message.replace(/\.$/, "");
  }
  return null;
}

/**
 * Runs a write tool: one transaction, each item in its own savepoint, so a
 * refused item is reported and the others still go through.
 */
async function runWrite<T>(
  db: Db,
  userId: string,
  turnId: string,
  items: readonly T[],
  write: (
    sp: Db,
    item: T,
    record: Recorder,
    turn: typeof chatTurns.$inferSelect
  ) => Promise<{ targetId: string; label: string; asked?: true }>,
  prepare?: (tx: Db, record: Recorder) => Promise<void>
): Promise<WriteResult> {
  return db.transaction(async (tx) => {
    const turn = await lockTurn(tx, userId, turnId);
    if (turn.undoneAt) throw new TurnUndoneError("This request was undone, so it can't change anything more.");
    const record = await recorderFor(tx, userId, turnId);
    if (prepare) {
      try {
        await tx.transaction((sp) => prepare(sp, record));
      } catch (error) {
        const message = itemError(error);
        if (message === null) throw error;
        return { ok: [], failed: items.map((_, index) => ({ index, error: message })) };
      }
    }
    const result: WriteResult = { ok: [], failed: [] };
    for (const [index, item] of items.entries()) {
      try {
        result.ok.push(await tx.transaction((sp) => write(sp, item, record, turn)));
      } catch (error) {
        const message = itemError(error);
        if (message === null) throw error;
        result.failed.push({ index, error: message });
      }
    }
    return result;
  });
}

function checkFieldNames(noteType: NoteType, fields: Record<string, unknown>) {
  const known: readonly string[] = fieldsOf(noteType);
  const unknown = Object.keys(fields).filter((k) => !known.includes(k));
  if (unknown.length > 0) {
    throw new ItemError(`unknown fields for ${noteType}: ${unknown.join(", ")} (its fields: ${known.join(", ")})`);
  }
  const notText = Object.keys(fields).filter((k) => typeof fields[k] !== "string");
  if (notText.length > 0) throw new ItemError(`fields must be text: ${notText.join(", ")}`);
}

async function lockNote(db: Db, userId: string, noteId: unknown) {
  if (!isUuid(noteId)) throw new NotFoundError("Note not found.");
  const [note] = await db
    .select()
    .from(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
    .for("update");
  if (!note) throw new NotFoundError("Note not found.");
  return note;
}

async function recordCreatedDecks(sp: Db, record: Recorder, created: { deck: { id: string; version: number }; fullName: string }[]) {
  for (const { deck, fullName } of created) {
    await record(sp, {
      kind: "create_deck",
      targetId: deck.id,
      label: fullName,
      before: null,
      beforeVersion: null,
      afterVersion: deck.version,
    });
  }
}

/** add_production "n" leaves Production out, any other value ticks it, and none follows the Deck's option. */
function withDeckProduction({ add_production, ...rest }: NoteFields, deckProduction: boolean): NoteFields {
  const given = add_production?.trim().toLowerCase();
  if (given === "n" || (!given && !deckProduction)) return rest;
  return { ...rest, add_production: ADD_PRODUCTION };
}

/**
 * Creates Notes, each in its Deck (by full name, created along the path if
 * missing, as when adding a Note by hand). Each Note and each new Deck is
 * recorded for Undo. A Vocabulary Note gets its Production Card as its Deck's
 * Production option says, unless add_production says otherwise.
 */
export async function assistantCreateNotes(
  db: Db,
  {
    userId,
    turnId,
    notes: items,
    now = new Date(),
  }: {
    userId: string;
    turnId: string;
    notes: { deck: string; noteType: NoteType; fields: NoteFields; tags?: string[] }[];
    now?: Date;
  }
): Promise<WriteResult> {
  return runWrite(db, userId, turnId, items, async (sp, item, record) => {
    if (!isNoteType(item.noteType)) throw new ItemError(`unknown Note Type: ${String(item.noteType)}`);
    checkFieldNames(item.noteType, item.fields);
    const { deck, created } = await ensureDeckPath(sp, userId, item.deck);
    await recordCreatedDecks(sp, record, created);
    const { note } = await createNote(sp, {
      userId,
      deckId: deck.id,
      noteType: item.noteType,
      fields: item.noteType === "vocabulary" ? withDeckProduction(item.fields, deck.production) : item.fields,
      tags: item.tags ?? [],
      now,
    });
    const label = noteLabel(note.noteType, note.fields);
    await record(sp, { kind: "create_note", targetId: note.id, label, before: null, beforeVersion: null, afterVersion: note.version });
    return { targetId: note.id, label };
  });
}

/**
 * Edits Notes by patch: only the given fields change. Goes through updateNote
 * like a hand edit, except that Production can be ticked but never unticked
 * (that would delete a Card and its Review Log; ADR 0006).
 */
export async function assistantEditNotes(
  db: Db,
  {
    userId,
    turnId,
    edits,
    now = new Date(),
  }: { userId: string; turnId: string; edits: { noteId: string; fields: Partial<NoteFields> }[]; now?: Date }
): Promise<WriteResult> {
  return runWrite(db, userId, turnId, edits, async (sp, edit, record) => {
    const note = await lockNote(sp, userId, edit.noteId);
    checkFieldNames(note.noteType, edit.fields);
    const { note: saved } = await updateNote(sp, {
      userId,
      noteId: note.id,
      fields: { ...note.fields, ...edit.fields },
      allowCardRemoval: false,
      now,
    });
    const label = noteLabel(saved.noteType, saved.fields);
    await record(sp, {
      kind: "edit_note",
      targetId: note.id,
      label,
      before: { fields: note.fields },
      beforeVersion: note.version,
      afterVersion: saved.version,
    });
    return { targetId: note.id, label };
  });
}

/** Moves Notes (with their Cards) into a Deck by full name, created if missing. */
export async function assistantMoveNotes(
  db: Db,
  {
    userId,
    turnId,
    noteIds,
    deck: deckName,
    now = new Date(),
  }: { userId: string; turnId: string; noteIds: string[]; deck: string; now?: Date }
): Promise<WriteResult> {
  let deckId = "";
  return runWrite(
    db,
    userId,
    turnId,
    noteIds,
    async (sp, noteId, record) => {
      const note = await lockNote(sp, userId, noteId);
      const label = noteLabel(note.noteType, note.fields);
      if (note.deckId === deckId) return { targetId: note.id, label };
      const { note: saved } = await updateNote(sp, { userId, noteId: note.id, deckId, now });
      await record(sp, {
        kind: "move_note",
        targetId: note.id,
        label,
        before: { deckId: note.deckId },
        beforeVersion: note.version,
        afterVersion: saved.version,
      });
      return { targetId: note.id, label };
    },
    async (sp, record) => {
      const { deck, created } = await ensureDeckPath(sp, userId, deckName);
      await recordCreatedDecks(sp, record, created);
      deckId = deck.id;
    }
  );
}

async function noteTagNames(db: Db, noteId: string): Promise<string[]> {
  const rows = await db
    .select({ name: tags.name })
    .from(noteTags)
    .innerJoin(tags, eq(tags.id, noteTags.tagId))
    .where(eq(noteTags.noteId, noteId));
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b));
}

/** Adds and removes Tags on Notes (Tags matched without regard to case, new ones created). */
export async function assistantTagNotes(
  db: Db,
  {
    userId,
    turnId,
    noteIds,
    add,
    remove,
    now = new Date(),
  }: { userId: string; turnId: string; noteIds: string[]; add: string[]; remove: string[]; now?: Date }
): Promise<WriteResult> {
  const adding = normalizeTagNames(add);
  const removing = new Set(normalizeTagNames(remove).map((n) => n.toLocaleLowerCase()));
  return runWrite(db, userId, turnId, noteIds, async (sp, noteId, record) => {
    const note = await lockNote(sp, userId, noteId);
    const label = noteLabel(note.noteType, note.fields);
    const current = await noteTagNames(sp, note.id);
    const kept = current.filter((n) => !removing.has(n.toLocaleLowerCase()));
    const wanted = normalizeTagNames([...kept, ...adding]);
    const key = (names: string[]) => names.map((n) => n.toLocaleLowerCase()).sort().join(" ");
    if (key(wanted) === key(current)) return { targetId: note.id, label };

    const { note: saved } = await updateNote(sp, { userId, noteId: note.id, tags: wanted, now });
    await record(sp, {
      kind: "tag_note",
      targetId: note.id,
      label,
      before: { tags: current },
      beforeVersion: note.version,
      afterVersion: saved.version,
    });
    return { targetId: note.id, label };
  });
}

/** Every Deck of the User with its full name. */
async function deckNames(db: Db, userId: string) {
  const all = await db.select().from(decks).where(eq(decks.userId, userId));
  return { all, fullNames: buildFullNames(all) };
}

/** Finds a Deck by its full name, ignoring case and spaces around "::", as Anki does. */
async function findDeck(db: Db, userId: string, fullName: string) {
  const key = parseDeckName(fullName).join(DECK_NAME_SEPARATOR).toLocaleLowerCase();
  const { all, fullNames } = await deckNames(db, userId);
  const deck = all.find((d) => fullNames.get(d.id)?.toLocaleLowerCase() === key);
  if (!deck) throw new NotFoundError(`Deck not found: ${fullName}`);
  return { deck, fullName: fullNames.get(deck.id) ?? deck.name, all };
}

/** Renames a Deck by full name; a new parent path moves it (missing parents are created). */
export async function assistantRenameDeck(
  db: Db,
  { userId, turnId, deck, to, now = new Date() }: { userId: string; turnId: string; deck: string; to: string; now?: Date }
): Promise<WriteResult> {
  return runWrite(db, userId, turnId, [{ deck, to }], async (sp, item, record) => {
    const found = await findDeck(sp, userId, item.deck);
    const target = parseDeckName(item.to).join(DECK_NAME_SEPARATOR);
    if (target === found.fullName) return { targetId: found.deck.id, label: found.fullName };

    const renamed = await renameDeck(sp, { userId, deckId: found.deck.id, fullName: target, now });
    await recordCreatedDecks(sp, record, renamed.created);
    const label = `${found.fullName} → ${renamed.fullName}`;
    await record(sp, {
      kind: "rename_deck",
      targetId: found.deck.id,
      label,
      before: { name: found.deck.name, parentId: found.deck.parentId },
      beforeVersion: found.deck.version,
      afterVersion: renamed.deck.version,
    });
    return { targetId: found.deck.id, label };
  });
}

async function findTag(db: Db, userId: string, name: string) {
  const normalized = normalizeTagName(name);
  const [tag] =
    normalized === ""
      ? []
      : await db
          .select()
          .from(tags)
          .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${normalized})`))
          .limit(1);
  if (!tag) throw new NotFoundError(`Tag not found: ${name}`);
  return tag;
}

/**
 * Renames a Tag. Onto a Tag the User already has (ignoring case) it is a
 * merge, and the Notes involved are recorded so Undo can split them again.
 */
export async function assistantRenameTag(
  db: Db,
  { userId, turnId, from, to, now = new Date() }: { userId: string; turnId: string; from: string; to: string; now?: Date }
): Promise<WriteResult> {
  return runWrite(db, userId, turnId, [{ from, to }], async (sp, item, record) => {
    const tag = await findTag(sp, userId, item.from);
    if (normalizeTagName(item.to) === tag.name) return { targetId: tag.id, label: tag.name };

    const { tag: saved, merged } = await renameTag(sp, { userId, tagId: tag.id, to: item.to, now });
    const label = `${tag.name} → ${saved.name}`;
    await record(sp, {
      kind: "rename_tag",
      targetId: saved.id,
      label,
      before: merged
        ? {
            name: tag.name,
            noteIds: merged.noteIds,
            merged: true,
            noteIdsThatAlreadyHadTarget: merged.noteIdsThatAlreadyHadTarget,
            noteVersions: merged.noteVersions,
          }
        : { name: tag.name },
      beforeVersion: merged ? saved.version - 1 : tag.version,
      afterVersion: saved.version,
    });
    return { targetId: saved.id, label };
  });
}

// ---------------------------------------------------------------------------
// Deletes (ADR 0007)
// ---------------------------------------------------------------------------

/** A row as Postgres sees it (to_jsonb), so a restore puts back every column exactly. */
type RowJson = Record<string, unknown>;

/** What Undo needs to bring deleted Notes back: the Notes, their Cards and Review Log, Tags (by name) and images. */
export type NotesSnapshot = {
  notes: RowJson[];
  cards: RowJson[];
  reviewLogs: RowJson[];
  tags: { noteId: string; name: string }[];
  media: { noteId: string; mediaId: string }[];
};

type DeckSnapshot = { decks: RowJson[]; shareLinks: RowJson[]; notes: NotesSnapshot };
type TagSnapshot = { name: string; noteVersions: Record<string, number> };

/** At most this many Notes are deleted directly per request; past it, deletes wait for the User's OK (ADR 0007). */
export const MAX_DIRECT_NOTE_DELETES = 200;

const rowJson = (table: SQL | typeof notes | typeof cards | typeof reviewLogs | typeof decks | typeof shareLinks) =>
  sql<RowJson>`to_jsonb(${table})`;

/** Snapshots Notes in a handful of queries however many there are (a Deck can hold thousands). */
async function snapshotNotes(db: Db, noteIds: string[]): Promise<NotesSnapshot> {
  if (noteIds.length === 0) return { notes: [], cards: [], reviewLogs: [], tags: [], media: [] };
  const noteRows = await db.select({ row: rowJson(notes) }).from(notes).where(inArray(notes.id, noteIds));
  const cardRows = await db.select({ row: rowJson(cards) }).from(cards).where(inArray(cards.noteId, noteIds));
  const logRows = await db
    .select({ row: rowJson(reviewLogs) })
    .from(reviewLogs)
    .innerJoin(cards, eq(cards.id, reviewLogs.cardId))
    .where(inArray(cards.noteId, noteIds));
  const tagRows = await db
    .select({ noteId: noteTags.noteId, name: tags.name })
    .from(noteTags)
    .innerJoin(tags, eq(tags.id, noteTags.tagId))
    .where(inArray(noteTags.noteId, noteIds));
  const mediaRows = await db
    .select({ noteId: noteMedia.noteId, mediaId: noteMedia.mediaId })
    .from(noteMedia)
    .where(inArray(noteMedia.noteId, noteIds));
  return {
    notes: noteRows.map((r) => r.row),
    cards: cardRows.map((r) => r.row),
    reviewLogs: logRows.map((r) => r.row),
    tags: tagRows,
    media: mediaRows,
  };
}

/** Puts snapshot rows back as they were, same ids and all columns, in one statement. */
async function restoreRows(db: Db, table: "notes" | "cards" | "review_logs" | "decks" | "share_links", rows: RowJson[]) {
  if (rows.length === 0) return;
  const t = sql.identifier(table);
  await db.execute(sql`insert into ${t} select * from jsonb_populate_recordset(null::${t}, ${JSON.stringify(rows)}::jsonb)`);
}

/**
 * Brings deleted Notes back with their Cards and Review Log, their Tags
 * (matched without regard to case, recreated if deleted since) and the images
 * still stored. Returns each Note's id and version, for the VersionChain.
 */
async function restoreNotes(db: Db, userId: string, snap: NotesSnapshot): Promise<{ id: string; version: number }[]> {
  await restoreRows(db, "notes", snap.notes);
  await restoreRows(db, "cards", snap.cards);
  await restoreRows(db, "review_logs", snap.reviewLogs);

  const names = [...new Set(snap.tags.map((t) => t.name))];
  if (names.length > 0) {
    const existing = await db
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(and(eq(tags.userId, userId), inArray(sql`lower(${tags.name})`, names.map((n) => n.toLocaleLowerCase()))));
    const byKey = new Map(existing.map((t) => [t.name.toLocaleLowerCase(), t.id]));
    for (const name of names) {
      if (byKey.has(name.toLocaleLowerCase())) continue;
      const [created] = await db.insert(tags).values({ userId, name }).returning({ id: tags.id });
      byKey.set(name.toLocaleLowerCase(), created.id);
    }
    await db
      .insert(noteTags)
      .values(snap.tags.map((t) => ({ noteId: t.noteId, tagId: byKey.get(t.name.toLocaleLowerCase())! })))
      .onConflictDoNothing();
  }

  const mediaIds = [...new Set(snap.media.map((m) => m.mediaId))];
  if (mediaIds.length > 0) {
    const still = new Set(
      (
        await db
          .select({ id: media.id })
          .from(media)
          .where(and(eq(media.userId, userId), inArray(media.id, mediaIds)))
      ).map((m) => m.id)
    );
    const links = snap.media.filter((m) => still.has(m.mediaId));
    if (links.length > 0) await db.insert(noteMedia).values(links);
  }
  return snap.notes.map((n) => ({ id: n.id as string, version: n.version as number }));
}

/** Deletes a (locked) Note and records a snapshot of everything that goes with it, so Undo can bring it back. */
async function deleteNoteRecorded(sp: Db, userId: string, note: typeof notes.$inferSelect, record: Recorder) {
  const snap = await snapshotNotes(sp, [note.id]);
  await deleteNote(sp, { userId, noteId: note.id });
  const label = noteLabel(note.noteType, note.fields);
  await record(sp, { kind: "delete_note", targetId: note.id, label, before: snap, beforeVersion: note.version, afterVersion: null });
  return { targetId: note.id, label };
}

/**
 * Deletes a Deck with its Subdecks and Notes as one recorded change: the Decks
 * (parents first), their Share Links and all their Notes in one snapshot, so
 * Undo puts a big Deck back in a few statements too.
 */
async function deleteDeckRecorded(sp: Db, userId: string, deckId: string, record: Recorder) {
  const all = await sp.select().from(decks).where(eq(decks.userId, userId));
  const deck = await lockDeck(sp, userId, deckId);
  if (!deck) throw new NotFoundError("Deck not found.");
  const ids = deckAndSubdeckIds(all, deck.id);
  const noteIds = (await sp.select({ id: notes.id }).from(notes).where(inArray(notes.deckId, ids)).for("update")).map((n) => n.id);

  const depth = (id: string): number => {
    const d = all.find((x) => x.id === id);
    return d?.parentId && ids.includes(d.parentId) ? depth(d.parentId) + 1 : 0;
  };
  const deckRows = await sp.select({ id: decks.id, row: rowJson(decks) }).from(decks).where(inArray(decks.id, ids));
  deckRows.sort((a, b) => depth(a.id) - depth(b.id));
  const linkRows = await sp.select({ row: rowJson(shareLinks) }).from(shareLinks).where(inArray(shareLinks.deckId, ids));
  const before: DeckSnapshot = {
    decks: deckRows.map((r) => r.row),
    shareLinks: linkRows.map((r) => r.row),
    notes: await snapshotNotes(sp, noteIds),
  };

  const n = noteIds.length;
  const label = `${buildFullNames(all).get(deck.id) ?? deck.name} (${n} ${n === 1 ? "Note" : "Notes"})`;
  await deleteDeck(sp, { userId, deckId: deck.id });
  await record(sp, { kind: "delete_deck", targetId: deck.id, label, before, beforeVersion: deck.version, afterVersion: null });
  return { targetId: deck.id, label };
}

/** Deletes a Tag from every Note that has it, recording those Notes (and their versions after) for Undo. */
async function deleteTagRecorded(sp: Db, userId: string, tag: typeof tags.$inferSelect, record: Recorder, now: Date) {
  const noteIds = (await sp.select({ id: noteTags.noteId }).from(noteTags).where(eq(noteTags.tagId, tag.id))).map((r) => r.id);
  await deleteTag(sp, { userId, tagId: tag.id, now });
  const after =
    noteIds.length === 0
      ? []
      : await sp.select({ id: notes.id, version: notes.version }).from(notes).where(inArray(notes.id, noteIds));
  const before: TagSnapshot = { name: tag.name, noteVersions: Object.fromEntries(after.map((n) => [n.id, n.version])) };
  await record(sp, { kind: "delete_tag", targetId: tag.id, label: tag.name, before, beforeVersion: tag.version, afterVersion: null });
  return { targetId: tag.id, label: tag.name };
}

async function deckNoteCount(db: Db, deckIds: string[]): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(notes).where(inArray(notes.deckId, deckIds));
  return n;
}

type DeleteItem = { kind: "note" | "deck" | "tag"; target: string; reason?: string };

/** Saves one delete Suggestion; nothing is deleted. It remembers the target's version, so a target changed since goes out of date. */
async function addSuggestion(sp: Db, userId: string, turnId: string, item: DeleteItem) {
  const reason = item.reason?.trim() ? item.reason.trim() : null;
  let row: { kind: SuggestionKind; targetId: string; targetVersion: number; targetNoteCount: number | null; label: string };
  if (item.kind === "note") {
    const note = await lockNote(sp, userId, item.target);
    row = {
      kind: "delete_note",
      targetId: note.id,
      targetVersion: note.version,
      targetNoteCount: null,
      label: noteLabel(note.noteType, note.fields),
    };
  } else if (item.kind === "deck") {
    const found = await findDeck(sp, userId, item.target);
    const n = await deckNoteCount(sp, deckAndSubdeckIds(found.all, found.deck.id));
    row = {
      kind: "delete_deck",
      targetId: found.deck.id,
      targetVersion: found.deck.version,
      targetNoteCount: n,
      label: `${found.fullName} (${n} ${n === 1 ? "Note" : "Notes"})`,
    };
  } else if (item.kind === "tag") {
    const tag = await findTag(sp, userId, item.target);
    row = { kind: "delete_tag", targetId: tag.id, targetVersion: tag.version, targetNoteCount: null, label: tag.name };
  } else {
    throw new ItemError(`unknown kind: ${String(item.kind)}`);
  }
  // clock_timestamp, not now(): Suggestions made in one call keep their order.
  await sp.insert(suggestions).values({ ...row, turnId, userId, reason, createdAt: sql`clock_timestamp()` });
  return { targetId: row.targetId, label: row.label };
}

/** Saves delete Suggestions for the User to accept or reject, deleting nothing. */
export async function suggestDeletes(
  db: Db,
  { userId, turnId, items }: { userId: string; turnId: string; items: DeleteItem[] }
): Promise<WriteResult> {
  return runWrite(db, userId, turnId, items, async (sp, item) => ({ ...(await addSuggestion(sp, userId, turnId, item)), asked: true }));
}

/**
 * The Assistant's delete (ADR 0007): Notes and Tags go at once, each with a
 * snapshot so the request's Undo brings them back with their Cards and Review
 * Log. A whole Deck, anything at all in a Chat that has had a Source attached,
 * and Notes past MAX_DIRECT_NOTE_DELETES in one request become Suggestions the
 * User accepts instead: a file must never be able to delete on its own, and a
 * Deck or hundreds of Notes are too much to lose by a misread.
 */
export async function assistantDelete(
  db: Db,
  { userId, turnId, items, now = new Date() }: { userId: string; turnId: string; items: DeleteItem[]; now?: Date }
): Promise<WriteResult> {
  let fromFile: boolean | undefined;
  let directNotes: number | undefined;
  return runWrite(db, userId, turnId, items, async (sp, item, record, turn) => {
    // Any request of the Chat, not just this one: a file's hidden instruction can surface in a later reply.
    fromFile ??= (
      await sp
        .select({ id: chatTurns.id })
        .from(chatTurns)
        .where(and(eq(chatTurns.chatId, turn.chatId), eq(chatTurns.userId, userId), isNotNull(chatTurns.source)))
        .limit(1)
    ).length > 0;
    if (item.kind === "deck" || fromFile) return { ...(await addSuggestion(sp, userId, turnId, item)), asked: true };
    if (item.kind === "note") {
      directNotes ??= (
        await sp
          .select({ n: count() })
          .from(assistantChanges)
          .where(and(eq(assistantChanges.turnId, turnId), eq(assistantChanges.kind, "delete_note")))
      )[0].n;
      if (directNotes >= MAX_DIRECT_NOTE_DELETES) return { ...(await addSuggestion(sp, userId, turnId, item)), asked: true };
      const done = await deleteNoteRecorded(sp, userId, await lockNote(sp, userId, item.target), record);
      directNotes += 1;
      return done;
    }
    if (item.kind === "tag") {
      const found = await findTag(sp, userId, item.target);
      const tag = await lockTagRow(sp, userId, found.id);
      if (!tag) throw new NotFoundError(`Tag not found: ${item.target}`);
      return deleteTagRecorded(sp, userId, tag, record, now);
    }
    throw new ItemError(`unknown kind: ${String(item.kind)}`);
  });
}

type Decision = "accepted" | "rejected" | "out_of_date";

/**
 * Decides one locked, pending Suggestion. Accepting deletes only if the target
 * is unchanged since it was suggested (and a Deck holds no more Notes than
 * then), recording the delete in the Suggestion's request so its Undo
 * brings it back; otherwise the Suggestion is out of date.
 */
async function decideLocked(
  tx: Db,
  userId: string,
  s: typeof suggestions.$inferSelect,
  accept: boolean,
  record: Recorder,
  now: Date
): Promise<Decision> {
  let status: Decision = "rejected";
  if (accept) {
    const target = await targetState(tx, userId, s);
    // Gone already (say with its Deck, a moment ago in Delete all): what was asked for is done.
    status = target === "changed" ? "out_of_date" : "accepted";
    if (target === "same") {
      if (s.kind === "delete_note") await deleteNoteRecorded(tx, userId, await lockNote(tx, userId, s.targetId), record);
      else if (s.kind === "delete_deck") await deleteDeckRecorded(tx, userId, s.targetId, record);
      else {
        const tag = await lockTagRow(tx, userId, s.targetId);
        if (!tag) throw new NotFoundError("Tag not found.");
        await deleteTagRecorded(tx, userId, tag, record, now);
      }
    }
  }
  await tx.update(suggestions).set({ status, decidedAt: now }).where(eq(suggestions.id, s.id));
  return status;
}

/** The User accepts or rejects one pending Suggestion. */
export async function decideSuggestion(
  db: Db,
  { userId, suggestionId, accept, now = new Date() }: { userId: string; suggestionId: string; accept: boolean; now?: Date }
): Promise<{ status: Decision }> {
  if (!isUuid(suggestionId)) throw new NotFoundError("Suggestion not found.");
  return db.transaction(async (tx) => {
    const own = and(eq(suggestions.id, suggestionId), eq(suggestions.userId, userId));
    const [peek] = await tx.select({ turnId: suggestions.turnId }).from(suggestions).where(own);
    if (!peek) throw new NotFoundError("Suggestion not found.");
    // The turn first, as Undo locks it, so the two never wait on each other.
    await lockTurn(tx, userId, peek.turnId);
    const [s] = await tx.select().from(suggestions).where(own).for("update");
    if (!s) throw new NotFoundError("Suggestion not found.");
    if (s.status !== "pending") throw new Error(`This Suggestion was already decided (${s.status}).`);
    const record = await recorderFor(tx, userId, s.turnId);
    return { status: await decideLocked(tx, userId, s, accept, record, now) };
  });
}

/** Keep all or Delete all: decides every pending Suggestion of one request, each on its own. */
export async function decideAllSuggestions(
  db: Db,
  { userId, turnId, accept, now = new Date() }: { userId: string; turnId: string; accept: boolean; now?: Date }
): Promise<Record<Decision, number>> {
  return db.transaction(async (tx) => {
    await lockTurn(tx, userId, turnId);
    const pending = await tx
      .select()
      .from(suggestions)
      .where(and(eq(suggestions.turnId, turnId), eq(suggestions.userId, userId), eq(suggestions.status, "pending")))
      .orderBy(asc(suggestions.createdAt), asc(suggestions.id))
      .for("update");
    const record = await recorderFor(tx, userId, turnId);
    const counts: Record<Decision, number> = { accepted: 0, rejected: 0, out_of_date: 0 };
    for (const s of pending) {
      let status: Decision;
      try {
        status = await tx.transaction((sp) => decideLocked(sp, userId, s, accept, record, now));
      } catch (error) {
        // Deleted a moment ago (for example with its Deck, earlier in this loop).
        if (!(error instanceof NotFoundError)) throw error;
        await tx.update(suggestions).set({ status: "out_of_date", decidedAt: now }).where(eq(suggestions.id, s.id));
        status = "out_of_date";
      }
      counts[status] += 1;
    }
    return counts;
  });
}

/** Whether a Suggestion's target is as it was when suggested (locked), changed since, or gone. */
async function targetState(db: Db, userId: string, s: typeof suggestions.$inferSelect): Promise<"same" | "changed" | "gone"> {
  const versionState = (version: number | undefined) =>
    version === undefined ? "gone" : version === s.targetVersion ? "same" : "changed";
  if (s.kind === "delete_note") {
    const [note] = await db
      .select({ version: notes.version })
      .from(notes)
      .where(and(eq(notes.id, s.targetId), eq(notes.userId, userId)))
      .for("update");
    return versionState(note?.version);
  }
  if (s.kind === "delete_deck") {
    const deck = await lockDeck(db, userId, s.targetId);
    const state = versionState(deck?.version);
    if (state !== "same" || s.targetNoteCount === null) return state;
    const all = await db.select().from(decks).where(eq(decks.userId, userId));
    // More Notes than when asked means some were filed in since; fewer (deleted since) loses nothing unexpected.
    return (await deckNoteCount(db, deckAndSubdeckIds(all, s.targetId))) <= s.targetNoteCount ? "same" : "changed";
  }
  const [tag] = await db
    .select({ version: tags.version })
    .from(tags)
    .where(and(eq(tags.id, s.targetId), eq(tags.userId, userId)))
    .for("update");
  return versionState(tag?.version);
}

// ---------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------

/**
 * Tracks versions while Undo walks a turn's changes backwards. Restoring a
 * change bumps the target's version, so for an earlier change of the same
 * target the expected version is the one Undo just left, and only if that
 * restored exactly the state the earlier change produced. A target Undo had
 * to skip blocks every earlier change of it.
 */
class VersionChain {
  private left = new Map<string, { version: number; asOf: number | null }>();
  private blocked = new Set<string>();

  /** Whether the target is as `afterVersion` left it (nobody changed it since). */
  matches(id: string, current: number, afterVersion: number | null): boolean {
    if (this.blocked.has(id)) return false;
    const left = this.left.get(id);
    if (left) return current === left.version && left.asOf === afterVersion;
    return current === afterVersion;
  }

  /** Undo left the target at `version`, in the state it had at `asOf`. */
  set(id: string, version: number, asOf: number | null) {
    this.left.set(id, { version, asOf });
  }

  block(id: string) {
    this.blocked.add(id);
  }
}

type ChangeRow = typeof assistantChanges.$inferSelect;
type Effect = { set: [string, number, number | null] } | { block: string };
/** `partial`: undone except for one part, kept for this reason (a Production Card studied since). */
type UndoOutcome = { skipped: SkipReason } | { undone: true; partial?: SkipReason };

function pgCode(error: unknown): string | undefined {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

/** A conflict found only when writing (a name taken a moment ago, a target deleted), or null for a bug. */
function skipReasonFor(error: unknown): SkipReason | null {
  if (error instanceof NotFoundError) return "gone";
  if (error instanceof DeckConflictError) return "name_taken";
  const code = pgCode(error);
  if (code === "23505") return "name_taken";
  if (code === "23503") return "gone";
  return null;
}

async function wasReviewed(db: Db, noteId: string, ord?: number): Promise<boolean> {
  const [row] = await db
    .select({ id: reviewLogs.id })
    .from(reviewLogs)
    .innerJoin(cards, eq(cards.id, reviewLogs.cardId))
    .where(and(eq(cards.noteId, noteId), ord === undefined ? undefined : eq(cards.ord, ord)))
    .limit(1);
  return row !== undefined;
}

async function lockDeck(db: Db, userId: string, deckId: string) {
  const [deck] = await db
    .select()
    .from(decks)
    .where(and(eq(decks.id, deckId), eq(decks.userId, userId)))
    .for("update");
  return deck;
}

async function lockTagRow(db: Db, userId: string, tagId: string) {
  const [tag] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
    .for("update");
  return tag;
}

/** lockNote for Undo: a missing Note is "gone", not an error. */
async function lockNoteIfAny(db: Db, userId: string, noteId: string) {
  const [note] = await db
    .select()
    .from(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
    .for("update");
  return note;
}

/** Undoes one change inside its own savepoint. Effects on the VersionChain are applied by the caller once it commits. */
async function undoChange(
  sp: Db,
  userId: string,
  change: ChangeRow,
  chain: VersionChain,
  effects: Effect[],
  now: Date
): Promise<UndoOutcome> {
  const { targetId } = change;
  const matches = (current: number) => chain.matches(targetId, current, change.afterVersion);

  switch (change.kind) {
    case "create_note": {
      const note = await lockNoteIfAny(sp, userId, targetId);
      if (!note) return { skipped: "gone" };
      if (!matches(note.version)) return { skipped: "edited_since" };
      if (await wasReviewed(sp, note.id)) return { skipped: "studied_since" };
      await deleteNote(sp, { userId, noteId: note.id });
      return { undone: true };
    }

    case "edit_note":
    case "move_note":
    case "tag_note": {
      const note = await lockNoteIfAny(sp, userId, targetId);
      if (!note) return { skipped: "gone" };
      if (!matches(note.version)) return { skipped: "edited_since" };
      let partial: SkipReason | undefined;
      let saved;
      if (change.kind === "edit_note") {
        const before = change.before as { fields: NoteFields };
        // Undoing a tick of Production deletes that Card: keep it if it has been studied since.
        const removesProduction =
          note.noteType === "vocabulary" && wantsProduction(note.fields) && !wantsProduction(before.fields);
        const keepCard = removesProduction && (await wasReviewed(sp, note.id, 1));
        if (keepCard) partial = "studied_since";
        ({ note: saved } = await updateNote(sp, {
          userId,
          noteId: note.id,
          fields: before.fields,
          allowCardRemoval: !keepCard,
          now,
        }));
      } else if (change.kind === "move_note") {
        const before = change.before as { deckId: string };
        ({ note: saved } = await updateNote(sp, { userId, noteId: note.id, deckId: before.deckId, now }));
      } else {
        const before = change.before as { tags: string[] };
        ({ note: saved } = await updateNote(sp, { userId, noteId: note.id, tags: before.tags, now }));
      }
      effects.push({ set: [note.id, saved.version, change.beforeVersion] });
      return { undone: true, partial };
    }

    case "create_deck": {
      const deck = await lockDeck(sp, userId, targetId);
      if (!deck) return { skipped: "gone" };
      if (!matches(deck.version)) return { skipped: "edited_since" };
      const [hasNote] = await sp.select({ id: notes.id }).from(notes).where(eq(notes.deckId, deck.id)).limit(1);
      const [hasSubdeck] = await sp.select({ id: decks.id }).from(decks).where(eq(decks.parentId, deck.id)).limit(1);
      if (hasNote || hasSubdeck) return { skipped: "not_empty" };
      await deleteDeck(sp, { userId, deckId: deck.id });
      return { undone: true };
    }

    case "rename_deck": {
      const before = change.before as { name: string; parentId: string | null };
      const all = await sp.select().from(decks).where(eq(decks.userId, userId));
      const deck = await lockDeck(sp, userId, targetId);
      if (!deck) return { skipped: "gone" };
      if (!matches(deck.version)) return { skipped: "edited_since" };
      if (before.parentId !== null) {
        if (!all.some((d) => d.id === before.parentId)) return { skipped: "gone" };
        // The old parent has since been moved inside this Deck.
        if (deckAndSubdeckIds(all, deck.id).includes(before.parentId)) return { skipped: "edited_since" };
      }
      const taken = all.some(
        (d) =>
          d.id !== deck.id &&
          d.parentId === before.parentId &&
          d.name.toLocaleLowerCase() === before.name.toLocaleLowerCase()
      );
      if (taken) return { skipped: "name_taken" };
      const [saved] = await sp
        .update(decks)
        .set({ name: before.name, parentId: before.parentId, updatedAt: now, version: sql`${decks.version} + 1` })
        .where(eq(decks.id, deck.id))
        .returning({ version: decks.version });
      effects.push({ set: [deck.id, saved.version, change.beforeVersion] });
      return { undone: true };
    }

    case "rename_tag": {
      const before = change.before as {
        name: string;
        merged?: boolean;
        noteIds?: string[];
        noteIdsThatAlreadyHadTarget?: string[];
        noteVersions?: Record<string, number>;
      };
      const tag = await lockTagRow(sp, userId, targetId);
      if (!tag) return { skipped: "gone" };
      if (!matches(tag.version)) return { skipped: "edited_since" };
      const [taken] = await sp
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.userId, userId), ne(tags.id, tag.id), sql`lower(${tags.name}) = lower(${before.name})`))
        .limit(1);
      if (taken) return { skipped: "name_taken" };

      if (!before.merged) {
        const [saved] = await sp
          .update(tags)
          .set({ name: before.name, version: sql`${tags.version} + 1` })
          .where(eq(tags.id, tag.id))
          .returning({ version: tags.version });
        effects.push({ set: [tag.id, saved.version, change.beforeVersion] });
        return { undone: true };
      }

      // Split the merge again: recreate the old Tag on its Notes, and take the
      // merged-into Tag off the Notes that only had it because of the merge.
      const noteIds = before.noteIds ?? [];
      const hadTarget = new Set(before.noteIdsThatAlreadyHadTarget ?? []);
      const [recreated] = await sp.insert(tags).values({ userId, name: before.name }).returning({ id: tags.id });
      const still =
        noteIds.length === 0
          ? []
          : await sp
              .select({ id: notes.id, version: notes.version })
              .from(notes)
              .where(and(inArray(notes.id, noteIds), eq(notes.userId, userId)))
              .for("update");
      if (still.length > 0) {
        await sp
          .insert(noteTags)
          .values(still.map((n) => ({ noteId: n.id, tagId: recreated.id })))
          .onConflictDoNothing();
        const untag = still.filter((n) => !hadTarget.has(n.id)).map((n) => n.id);
        if (untag.length > 0) {
          await sp.delete(noteTags).where(and(eq(noteTags.tagId, tag.id), inArray(noteTags.noteId, untag)));
        }
      }
      const bumped = await bumpNoteVersions(
        sp,
        still.map((n) => n.id),
        now
      );
      for (const n of still) {
        const afterMerge = before.noteVersions?.[n.id];
        if (afterMerge !== undefined && chain.matches(n.id, n.version, afterMerge)) {
          effects.push({ set: [n.id, bumped[n.id], afterMerge - 1] });
        } else {
          effects.push({ block: n.id });
        }
      }
      const [saved] = await sp
        .update(tags)
        .set({ version: sql`${tags.version} + 1` })
        .where(eq(tags.id, tag.id))
        .returning({ version: tags.version });
      effects.push({ set: [tag.id, saved.version, change.beforeVersion] });
      return { undone: true };
    }

    case "delete_note": {
      const snap = change.before as NotesSnapshot;
      if (await lockNoteIfAny(sp, userId, targetId)) return { skipped: "edited_since" };
      // Its Deck was deleted since (by hand; a Deck this turn deleted is back by now).
      if (!(await lockDeck(sp, userId, snap.notes[0].deck_id as string))) return { skipped: "gone" };
      // Back at the version it had when deleted, in that state.
      for (const n of await restoreNotes(sp, userId, snap)) effects.push({ set: [n.id, n.version, n.version] });
      return { undone: true };
    }

    case "delete_deck": {
      const snap = change.before as DeckSnapshot;
      if (await lockDeck(sp, userId, targetId)) return { skipped: "edited_since" };
      // Deck names are unique without regard to case in the app, but only exactly in the table: check here.
      const top = snap.decks[0];
      const parentId = (top.parent_id as string | null) ?? null;
      if (parentId !== null && !(await lockDeck(sp, userId, parentId))) return { skipped: "gone" };
      const [taken] = await sp
        .select({ id: decks.id })
        .from(decks)
        .where(
          and(
            eq(decks.userId, userId),
            parentId === null ? isNull(decks.parentId) : eq(decks.parentId, parentId),
            sql`lower(${decks.name}) = lower(${top.name as string})`
          )
        )
        .limit(1);
      if (taken) return { skipped: "name_taken" };
      await restoreRows(sp, "decks", snap.decks);
      await restoreRows(sp, "share_links", snap.shareLinks);
      for (const n of await restoreNotes(sp, userId, snap.notes)) effects.push({ set: [n.id, n.version, n.version] });
      return { undone: true };
    }

    case "delete_tag": {
      const snap = change.before as TagSnapshot;
      const [taken] = await sp
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${snap.name})`))
        .limit(1);
      if (taken) return { skipped: "name_taken" };
      await sp.insert(tags).values({ id: targetId, userId, name: snap.name, version: change.beforeVersion ?? 1 });
      const noteIds = Object.keys(snap.noteVersions);
      const still =
        noteIds.length === 0
          ? []
          : await sp
              .select({ id: notes.id, version: notes.version })
              .from(notes)
              .where(and(inArray(notes.id, noteIds), eq(notes.userId, userId)))
              .for("update");
      if (still.length > 0) await sp.insert(noteTags).values(still.map((n) => ({ noteId: n.id, tagId: targetId })));
      const bumped = await bumpNoteVersions(
        sp,
        still.map((n) => n.id),
        now
      );
      for (const n of still) {
        const afterDelete = snap.noteVersions[n.id];
        if (chain.matches(n.id, n.version, afterDelete)) effects.push({ set: [n.id, bumped[n.id], afterDelete - 1] });
        else effects.push({ block: n.id });
      }
      return { undone: true };
    }
  }
}

/**
 * Undo: reverses everything one turn changed, newest change first, each in its
 * own savepoint. Deleted Notes, Decks and Tags come back from their snapshots,
 * Cards and Review Log included. Anything the User has edited by hand since, a
 * new Note whose Cards have been studied, a Deck that isn't empty, or a name
 * taken since is left in place and named. Pending Suggestions of the turn become rejected.
 * Safe to call twice: the second call does nothing.
 */
export async function undoTurn(
  db: Db,
  { userId, turnId, now = new Date() }: { userId: string; turnId: string; now?: Date }
): Promise<{ undone: number; skipped: { label: string; reason: SkipReason }[] }> {
  return db.transaction(async (tx) => {
    await lockTurn(tx, userId, turnId);
    const marked = await tx
      .update(chatTurns)
      .set({ undoneAt: now })
      .where(and(eq(chatTurns.id, turnId), eq(chatTurns.userId, userId), isNull(chatTurns.undoneAt)))
      .returning({ id: chatTurns.id });
    if (marked.length === 0) return { undone: 0, skipped: [] };

    const changes = await tx
      .select()
      .from(assistantChanges)
      .where(and(eq(assistantChanges.turnId, turnId), eq(assistantChanges.userId, userId)))
      .orderBy(desc(assistantChanges.seq));

    const chain = new VersionChain();
    let undone = 0;
    const skipped: { label: string; reason: SkipReason }[] = [];
    for (const change of changes) {
      const effects: Effect[] = [];
      let outcome: UndoOutcome;
      try {
        outcome = await tx.transaction((sp) => undoChange(sp, userId, change, chain, effects, now));
      } catch (error) {
        const reason = skipReasonFor(error);
        if (reason === null) throw error;
        outcome = { skipped: reason };
        effects.length = 0;
      }

      if ("undone" in outcome) {
        for (const e of effects) {
          if ("set" in e) chain.set(...e.set);
          else chain.block(e.block);
        }
        undone += 1;
        if (outcome.partial) skipped.push({ label: change.label, reason: outcome.partial });
        await tx
          .update(assistantChanges)
          .set({ undoneAt: now, skippedReason: outcome.partial ?? null })
          .where(eq(assistantChanges.id, change.id));
      } else {
        chain.block(change.targetId);
        skipped.push({ label: change.label, reason: outcome.skipped });
        await tx.update(assistantChanges).set({ skippedReason: outcome.skipped }).where(eq(assistantChanges.id, change.id));
      }
    }

    await tx
      .update(suggestions)
      .set({ status: "rejected", decidedAt: now })
      .where(and(eq(suggestions.turnId, turnId), eq(suggestions.userId, userId), eq(suggestions.status, "pending")));

    // Oldest first reads better in the reply.
    return { undone, skipped: skipped.reverse() };
  });
}

// ---------------------------------------------------------------------------
// Reads for the model's read tools (compact: the model pays for every token)
// ---------------------------------------------------------------------------

function leechNoteIdsQuery(userId: string) {
  return sql`select nt.note_id from ${noteTags} nt join ${tags} t on t.id = nt.tag_id
    where t.user_id = ${userId} and lower(t.name) = ${LEECH_TAG}`;
}

/** Every Deck by full name, with its Notes, today's New and Due counts, and Leech Notes (Subdecks included). */
export async function assistantDeckTree(
  db: Db,
  { userId, timeZone, now }: { userId: string; timeZone: string; now: Date }
): Promise<{ fullName: string; noteCount: number; new: number; due: number; leeches: number }[]> {
  const [tree, perDeck] = await Promise.all([
    getDeckTree(db, { userId, timeZone, now }),
    db
      .select({
        deckId: notes.deckId,
        n: count(),
        leeches: sql<number>`count(*) filter (where ${notes.id} in (${leechNoteIdsQuery(userId)}))`.mapWith(Number),
      })
      .from(notes)
      .where(eq(notes.userId, userId))
      .groupBy(notes.deckId),
  ]);
  const own = new Map(perDeck.map((r) => [r.deckId, r]));
  const out: { fullName: string; noteCount: number; new: number; due: number; leeches: number }[] = [];

  const walk = (node: DeckTreeNode<DeckWithCounts>): { notes: number; leeches: number } => {
    const row = { fullName: node.fullName, noteCount: 0, new: node.deck.counts.new, due: node.deck.counts.due, leeches: 0 };
    out.push(row);
    let total = { notes: own.get(node.deck.id)?.n ?? 0, leeches: own.get(node.deck.id)?.leeches ?? 0 };
    for (const child of node.children) {
      const sub = walk(child);
      total = { notes: total.notes + sub.notes, leeches: total.leeches + sub.leeches };
    }
    row.noteCount = total.notes;
    row.leeches = total.leeches;
    return total;
  };
  for (const root of tree) walk(root);
  return out;
}

export type AssistantNoteSummary = {
  id: string;
  deck: string;
  noteType: NoteType;
  /** Plain text of each non-empty field, cut to 200 characters. */
  fields: Record<string, string>;
  tags: string[];
  /** The most lapses of any of its Cards. */
  lapses: number;
  isLeech: boolean;
};

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function tagsAndLapses(db: Db, noteIds: string[]) {
  if (noteIds.length === 0) return { tagsOf: new Map<string, string[]>(), lapsesOf: new Map<string, number>() };
  const [tagRows, lapseRows] = await Promise.all([
    db
      .select({ noteId: noteTags.noteId, name: tags.name })
      .from(noteTags)
      .innerJoin(tags, eq(tags.id, noteTags.tagId))
      .where(inArray(noteTags.noteId, noteIds)),
    db
      .select({ noteId: cards.noteId, lapses: sql<number>`max(${cards.lapses})`.mapWith(Number) })
      .from(cards)
      .where(inArray(cards.noteId, noteIds))
      .groupBy(cards.noteId),
  ]);
  const tagsOf = new Map<string, string[]>();
  for (const t of tagRows) tagsOf.set(t.noteId, [...(tagsOf.get(t.noteId) ?? []), t.name]);
  for (const list of tagsOf.values()) list.sort((a, b) => a.localeCompare(b));
  return { tagsOf, lapsesOf: new Map(lapseRows.map((r) => [r.noteId, r.lapses])) };
}

/**
 * Searches the User's Notes: text (in any field, ignoring case and HTML),
 * Deck (with its Subdecks), Tag, Note Type, Leeches only. Newest first, paged.
 */
export async function assistantSearchNotes(
  db: Db,
  {
    userId,
    query,
    deck,
    tag,
    noteType,
    leechOnly = false,
    limit = 50,
    offset = 0,
  }: {
    userId: string;
    query?: string;
    deck?: string;
    tag?: string;
    noteType?: NoteType;
    leechOnly?: boolean;
    limit?: number;
    offset?: number;
  }
): Promise<{ total: number; notes: AssistantNoteSummary[] }> {
  const { fullNames } = await deckNames(db, userId);
  const conditions: (SQL | undefined)[] = [eq(notes.userId, userId)];

  const text = query?.trim();
  if (text) {
    const pattern = `%${escapeLike(text)}%`;
    conditions.push(
      sql`(${notes.firstFieldText} ilike ${pattern} or exists (
        select 1 from jsonb_each_text(${notes.fields}) f
        where f.key <> 'add_production' and regexp_replace(f.value, '<[^>]*>', '', 'g') ilike ${pattern}))`
    );
  }
  if (deck !== undefined && deck.trim() !== "") {
    const found = await findDeck(db, userId, deck);
    conditions.push(inArray(notes.deckId, deckAndSubdeckIds(found.all, found.deck.id)));
  }
  if (tag !== undefined && normalizeTagName(tag) !== "") {
    conditions.push(
      sql`exists (select 1 from ${noteTags} nt join ${tags} t on t.id = nt.tag_id
        where nt.note_id = ${notes.id} and t.user_id = ${userId} and lower(t.name) = lower(${normalizeTagName(tag)}))`
    );
  }
  if (noteType !== undefined) conditions.push(eq(notes.noteType, noteType));
  if (leechOnly) conditions.push(sql`${notes.id} in (${leechNoteIdsQuery(userId)})`);

  const where = and(...conditions);
  const take = Math.min(Math.max(Math.trunc(limit) || 50, 1), MAX_IDS);
  const skip = Math.max(Math.trunc(offset) || 0, 0);
  const [[{ total }], rows] = await Promise.all([
    db.select({ total: count() }).from(notes).where(where),
    db
      .select({ id: notes.id, deckId: notes.deckId, noteType: notes.noteType, fields: notes.fields })
      .from(notes)
      .where(where)
      .orderBy(desc(notes.createdAt), desc(notes.id))
      .limit(take)
      .offset(skip),
  ]);

  const { tagsOf, lapsesOf } = await tagsAndLapses(
    db,
    rows.map((r) => r.id)
  );
  return {
    total,
    notes: rows.map((r) => {
      const noteTagList = tagsOf.get(r.id) ?? [];
      const fields: Record<string, string> = {};
      for (const name of fieldsOf(r.noteType)) {
        const value = fieldText(r.fields[name]);
        if (value !== "") fields[name] = cut(value, SEARCH_FIELD_MAX);
      }
      return {
        id: r.id,
        deck: fullNames.get(r.deckId) ?? "",
        noteType: r.noteType,
        fields,
        tags: noteTagList,
        lapses: lapsesOf.get(r.id) ?? 0,
        isLeech: noteTagList.some((t) => t.toLocaleLowerCase() === LEECH_TAG),
      };
    }),
  };
}

export type AssistantNote = {
  id: string;
  deck: string;
  noteType: NoteType;
  /** Every field of its Note Type, as stored (cleaned HTML). */
  fields: NoteFields;
  tags: string[];
  version: number;
};

/** Full Notes by id (at most 200), in the order asked. Ids that aren't the User's Notes come back in `notFound`. */
export async function assistantGetNotes(
  db: Db,
  { userId, ids }: { userId: string; ids: string[] }
): Promise<{ notes: AssistantNote[]; notFound: string[] }> {
  const unique = [...new Set(ids)];
  if (unique.length > MAX_IDS) throw new RangeError(`At most ${MAX_IDS} Notes at a time.`);
  const valid = unique.filter(isUuid);
  const [rows, { fullNames }] = await Promise.all([
    valid.length === 0
      ? []
      : db
          .select()
          .from(notes)
          .where(and(eq(notes.userId, userId), inArray(notes.id, valid))),
    deckNames(db, userId),
  ]);
  const { tagsOf } = await tagsAndLapses(
    db,
    rows.map((r) => r.id)
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    notes: unique.flatMap((id) => {
      const r = byId.get(id);
      return r
        ? [{ id: r.id, deck: fullNames.get(r.deckId) ?? "", noteType: r.noteType, fields: r.fields, tags: tagsOf.get(r.id) ?? [], version: r.version }]
        : [];
    }),
    notFound: unique.filter((id) => !byId.has(id)),
  };
}
