/**
 * Database schema for milestone 1. Table and column names follow CONTEXT.md
 * and the data model in docs/stack.md. Every table holding User data has a
 * user_id, and Row Level Security is on for all of them with no policies:
 * only our server (through Drizzle) talks to the database.
 */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { NOTE_TYPES, type NoteFields } from "@/lib/core/note-types";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
/**
 * Bumped by 1 on every write to the row, by hand or by the Assistant, so Undo
 * can tell whether the User changed it since (ADR 0006: a version, not `updated_at`).
 */
const version = () => integer("version").notNull().default(1);
const userId = () =>
  uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

/** User, Admin and the daily Usage Limit. `id` is the Supabase Auth user id. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  role: text("role", { enum: ["admin", "user"] }).notNull().default("user"),
  uiLanguage: text("ui_language", { enum: ["th", "en"] }).notNull().default("th"),
  timeZone: text("time_zone").notNull().default("Asia/Bangkok"),
  usageLimit: integer("usage_limit").notNull().default(20),
  createdAt: createdAt(),
}).enableRLS();

/** One-time Invite Link. Only the SHA-256 of the token is stored. */
export const inviteLinks = pgTable("invite_links", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  usedBy: uuid("used_by").references(() => users.id, { onDelete: "set null" }),
  usedAt: timestamp("used_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  /** Who the Admin made it for, e.g. "Mint" (optional, only the Admin sees it). */
  note: text("note"),
  /** Set when the Admin revokes a link that hasn't been used. */
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
}).enableRLS();

/** Deck and Subdeck. `name` is one part; the full `A::B::C` name comes from the parents. */
export const decks = pgTable(
  "decks",
  {
    id: id(),
    userId: userId(),
    parentId: uuid("parent_id").references((): AnyPgColumn => decks.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    newPerDay: integer("new_per_day").notNull().default(20),
    reviewsPerDay: integer("reviews_per_day").notNull().default(200),
    /** Whether new Vocabulary Notes in this Deck start with Production ticked. */
    production: boolean("production").notNull().default(true),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("decks_user_parent_name").on(t.userId, t.parentId, t.name).nullsNotDistinct()]
).enableRLS();

/** Note. Its Note Type is defined in code (src/lib/core/note-types.ts), not in a table. */
export const notes = pgTable(
  "notes",
  {
    id: id(),
    userId: userId(),
    deckId: uuid("deck_id")
      .notNull()
      .references(() => decks.id, { onDelete: "cascade" }),
    noteType: text("note_type", { enum: NOTE_TYPES }).notNull(),
    fields: jsonb("fields").$type<NoteFields>().notNull(),
    /** Plain text of the first field (Anki's "sfld"): the duplicate check, and Browse sorting later. */
    firstFieldText: text("first_field_text").notNull().default(""),
    ankiGuid: text("anki_guid"),
    version: version(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("notes_user_deck").on(t.userId, t.deckId),
    index("notes_user_first_field").on(t.userId, sql`lower(${t.firstFieldText})`),
    uniqueIndex("notes_user_anki_guid").on(t.userId, t.ankiGuid).where(sql`${t.ankiGuid} is not null`),
  ]
).enableRLS();

/**
 * Card: one per `ord` of its Note (0 = front→back, 1 = back→front). The Deck
 * comes from the Note, so Siblings always share a Deck. Schedule columns
 * mirror ts-fsrs's Card.
 */
export const cards = pgTable(
  "cards",
  {
    id: id(),
    noteId: uuid("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    userId: userId(),
    ord: smallint("ord").notNull(),
    state: smallint("state").notNull().default(0),
    due: timestamp("due", { withTimezone: true }).notNull().defaultNow(),
    stability: doublePrecision("stability").notNull().default(0),
    difficulty: doublePrecision("difficulty").notNull().default(0),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    learningSteps: integer("learning_steps").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    lastReview: timestamp("last_review", { withTimezone: true }),
    suspended: boolean("suspended").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [unique("cards_note_ord").on(t.noteId, t.ord), index("cards_user_due").on(t.userId, t.due)]
).enableRLS();

/** Review Log: every Review of a Card. Rating 1–4 = Again, Hard, Good, Easy. */
export const reviewLogs = pgTable(
  "review_logs",
  {
    id: id(),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    userId: userId(),
    rating: smallint("rating").notNull(),
    state: smallint("state").notNull(),
    due: timestamp("due", { withTimezone: true }).notNull(),
    stability: doublePrecision("stability").notNull(),
    difficulty: doublePrecision("difficulty").notNull(),
    elapsedDays: integer("elapsed_days").notNull(),
    lastElapsedDays: integer("last_elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull(),
    learningSteps: integer("learning_steps").notNull().default(0),
    /**
     * The Card's due time before this Review, for Undo. ts-fsrs's own `due`
     * above is the time of the last scheduling, not the due time. Null on
     * Reviews saved before it was added (migration 0007).
     */
    cardDue: timestamp("card_due", { withTimezone: true }),
    /** This Review put the "leech" Tag on the Note (it wasn't there), so Undo takes it off again. */
    addedLeechTag: boolean("added_leech_tag").notNull().default(false),
    durationMs: integer("duration_ms"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull(),
    origin: text("origin", { enum: ["app", "anki_import"] }).notNull().default("app"),
  },
  (t) => [index("review_logs_user_reviewed").on(t.userId, t.reviewedAt), index("review_logs_card").on(t.cardId)]
).enableRLS();

/** Tag: belongs to the User and works across all their Decks. */
export const tags = pgTable(
  "tags",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    version: version(),
    createdAt: createdAt(),
  },
  (t) => [unique("tags_user_name").on(t.userId, t.name)]
).enableRLS();

export const noteTags = pgTable(
  "note_tags",
  {
    noteId: uuid("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  // tag_id alone is indexed for Tag counts, Tag rename and delete, and the cascade.
  (t) => [primaryKey({ columns: [t.noteId, t.tagId] }), index("note_tags_tag").on(t.tagId)]
).enableRLS();

/**
 * Share Link: gives another User their own copy of a Deck (its Subdecks and
 * Notes, no Review Log). One per Deck; turning it off keeps the row so the
 * same link can be turned on again. The token is stored as is, so the owner
 * can copy the link again later (unlike Invite Links, it only copies Notes
 * the owner chose to share, to people who already have an account).
 */
export const shareLinks = pgTable(
  "share_links",
  {
    id: id(),
    userId: userId(),
    deckId: uuid("deck_id")
      .notNull()
      .references(() => decks.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    enabled: boolean("enabled").notNull().default(true),
    /** How many copies were made through it. */
    copies: integer("copies").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [unique("share_links_deck").on(t.deckId)]
).enableRLS();

/** Media: an image in a Note's fields, stored once per User (by SHA-256) in private Storage. */
export const media = pgTable(
  "media",
  {
    id: id(),
    userId: userId(),
    sha256: text("sha256").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    storagePath: text("storage_path").notNull(),
    createdAt: createdAt(),
  },
  // file_name is how /media/<name> finds an image, so it is unique per User too.
  (t) => [unique("media_user_sha256").on(t.userId, t.sha256), unique("media_user_file_name").on(t.userId, t.fileName)]
).enableRLS();

export const noteMedia = pgTable(
  "note_media",
  {
    noteId: uuid("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.mediaId] })]
).enableRLS();

/** A Chat between a User and the Assistant. */
export const chats = pgTable(
  "chats",
  {
    id: id(),
    userId: userId(),
    title: text("title"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("chats_user_updated").on(t.userId, t.updatedAt)]
).enableRLS();

export const TURN_STATUSES = ["running", "done", "error"] as const;

/** One User request and everything the Assistant did for it. Undo works per turn. */
/** What is kept of a Source after its request: a label for the Chat, never the file (docs/requirements.md). */
export type TurnSource = { kind: "pdf" | "image"; name: string; pages: number | null };

export const chatTurns = pgTable(
  "chat_turns",
  {
    id: id(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    userId: userId(),
    status: text("status", { enum: TURN_STATUSES }).notNull().default("running"),
    /** The Source the User attached to this request (its name only; the file itself is never stored). */
    source: jsonb("source").$type<TurnSource>(),
    createdAt: createdAt(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
  },
  (t) => [index("chat_turns_chat").on(t.chatId)]
).enableRLS();

/**
 * The Chat transcript, append-only: `content` is the Claude API content-block
 * array exactly as sent or received (the API refuses edited history).
 */
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: id(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    turnId: uuid("turn_id")
      .notNull()
      .references(() => chatTurns.id, { onDelete: "cascade" }),
    userId: userId(),
    seq: integer("seq").notNull(),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: jsonb("content").$type<unknown[]>().notNull(),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [unique("chat_messages_chat_seq").on(t.chatId, t.seq), index("chat_messages_turn").on(t.turnId)]
).enableRLS();

export const CHANGE_KINDS = [
  "create_note",
  "edit_note",
  "move_note",
  "tag_note",
  "create_deck",
  "rename_deck",
  "rename_tag",
  "delete_note",
  "delete_deck",
  "delete_tag",
] as const;

/**
 * One change the Assistant made directly, with what it looked like before,
 * so Undo can reverse it (ADR 0006). `before_version` / `after_version` are
 * the target's version just before and just after the change.
 */
export const assistantChanges = pgTable(
  "assistant_changes",
  {
    id: id(),
    turnId: uuid("turn_id")
      .notNull()
      .references(() => chatTurns.id, { onDelete: "cascade" }),
    userId: userId(),
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: CHANGE_KINDS }).notNull(),
    targetId: uuid("target_id").notNull(),
    label: text("label").notNull(),
    before: jsonb("before"),
    beforeVersion: integer("before_version"),
    afterVersion: integer("after_version"),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    skippedReason: text("skipped_reason"),
  },
  (t) => [unique("assistant_changes_turn_seq").on(t.turnId, t.seq)]
).enableRLS();

export const SUGGESTION_KINDS = ["delete_note", "delete_deck", "delete_tag"] as const;
export const SUGGESTION_STATUSES = ["pending", "accepted", "rejected", "out_of_date"] as const;

/**
 * A Suggestion: a delete the Assistant offers and the User accepts or
 * rejects. Accepting only runs while the target is unchanged since
 * (`target_version`, and for a Deck the Notes it holds), else it is out of date.
 */
export const suggestions = pgTable(
  "suggestions",
  {
    id: id(),
    turnId: uuid("turn_id")
      .notNull()
      .references(() => chatTurns.id, { onDelete: "cascade" }),
    userId: userId(),
    kind: text("kind", { enum: SUGGESTION_KINDS }).notNull(),
    targetId: uuid("target_id").notNull(),
    targetVersion: integer("target_version").notNull(),
    /** For a Deck: how many Notes it and its Subdecks held when suggested. */
    targetNoteCount: integer("target_note_count"),
    label: text("label").notNull(),
    reason: text("reason"),
    status: text("status", { enum: SUGGESTION_STATUSES }).notNull().default("pending"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("suggestions_turn").on(t.turnId)]
).enableRLS();

/** Assistant requests and tokens per User per local day (the Usage Limit resets at local midnight). */
export const assistantUsage = pgTable(
  "assistant_usage",
  {
    userId: userId(),
    day: text("day").notNull(),
    requests: integer("requests").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })]
).enableRLS();

/**
 * Public demo Assistant requests (POST /api/demo/assistant): one row per
 * request, so the per-visitor and daily caps and the daily token budget can
 * be counted, and each request can make at most MAX_STEPS model steps and one
 * title. `visitor_hash` is an
 * HMAC of the visitor's IP; the IP itself is never stored. Rows older than
 * two days are deleted as new requests come in.
 */
export const demoRequests = pgTable(
  "demo_requests",
  {
    id: id(),
    visitorHash: text("visitor_hash").notNull(),
    /** The Asia/Bangkok day it counts against (usageDay().key). */
    day: text("day").notNull(),
    steps: integer("steps").notNull().default(0),
    titled: boolean("titled").notNull().default(false),
    /** Tokens its steps used (input weighted as billed: cache writes 1.25×, reads 0.05×), for the daily token budget. */
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("demo_requests_day_visitor").on(t.day, t.visitorHash)]
).enableRLS();
