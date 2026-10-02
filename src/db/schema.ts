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
  (t) => [primaryKey({ columns: [t.noteId, t.tagId] })]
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
  (t) => [unique("media_user_sha256").on(t.userId, t.sha256)]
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
