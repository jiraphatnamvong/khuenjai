import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { notes, noteTags, tags } from "@/db/schema";
import { normalizeTagName } from "@/lib/core";
import { NotFoundError, type Tx } from "./notes";

type TagRow = typeof tags.$inferSelect;

/** A Tag name that is empty once cleaned. */
export class TagNameError extends Error {}

/** What a rename onto an existing Tag did, so it can be undone. */
export type TagMerge = {
  into: TagRow;
  /** Notes that had the renamed Tag. */
  noteIds: string[];
  /** Of those, the Notes that already had the Tag it merged into. */
  noteIdsThatAlreadyHadTarget: string[];
  /** Each Note's version after the merge. */
  noteVersions: Record<string, number>;
};

/** Bumps the version of Notes whose Tags changed. Returns each Note's new version. */
export async function bumpNoteVersions(tx: Db, noteIds: readonly string[], now: Date): Promise<Record<string, number>> {
  if (noteIds.length === 0) return {};
  const rows = await tx
    .update(notes)
    .set({ version: sql`${notes.version} + 1`, updatedAt: now })
    .where(inArray(notes.id, [...noteIds]))
    .returning({ id: notes.id, version: notes.version });
  return Object.fromEntries(rows.map((r) => [r.id, r.version]));
}

async function lockTag(tx: Tx, userId: string, tagId: string): Promise<TagRow> {
  const [tag] = await tx
    .select()
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
    .for("update");
  if (!tag) throw new NotFoundError("Tag not found.");
  return tag;
}

/**
 * Renames a Tag on every Note that has it, and bumps the Tag's version. When
 * the User already has a Tag with the new name (ignoring case), the two are
 * merged as in Anki: the Notes get that Tag, the renamed one is deleted, and
 * the Notes' versions are bumped since their Tags changed.
 */
export async function renameTag(
  db: Db,
  { userId, tagId, to, now = new Date() }: { userId: string; tagId: string; to: string; now?: Date }
): Promise<{ tag: TagRow; merged: TagMerge | null }> {
  const name = normalizeTagName(to);
  if (name === "") throw new TagNameError("A Tag name cannot be empty.");
  return db.transaction(async (tx) => {
    const from = await lockTag(tx, userId, tagId);
    const [into] = await tx
      .select()
      .from(tags)
      .where(and(eq(tags.userId, userId), ne(tags.id, tagId), sql`lower(${tags.name}) = lower(${name})`))
      .limit(1)
      .for("update");

    if (!into) {
      const [tag] = await tx
        .update(tags)
        .set({ name, version: sql`${tags.version} + 1` })
        .where(eq(tags.id, tagId))
        .returning();
      return { tag, merged: null };
    }

    const noteIds = (await tx.select({ id: noteTags.noteId }).from(noteTags).where(eq(noteTags.tagId, from.id))).map(
      (r) => r.id
    );
    const had =
      noteIds.length === 0
        ? []
        : (
            await tx
              .select({ id: noteTags.noteId })
              .from(noteTags)
              .where(and(eq(noteTags.tagId, into.id), inArray(noteTags.noteId, noteIds)))
          ).map((r) => r.id);
    if (noteIds.length > 0) {
      await tx
        .insert(noteTags)
        .values(noteIds.map((noteId) => ({ noteId, tagId: into.id })))
        .onConflictDoNothing();
    }
    await tx.delete(tags).where(eq(tags.id, from.id));
    const noteVersions = await bumpNoteVersions(tx, noteIds, now);
    const [tag] = await tx
      .update(tags)
      .set({ version: sql`${tags.version} + 1` })
      .where(eq(tags.id, into.id))
      .returning();
    return { tag, merged: { into: tag, noteIds, noteIdsThatAlreadyHadTarget: had, noteVersions } };
  });
}

/** Deletes a Tag, taking it off every Note that has it (bumping those Notes' versions). */
export async function deleteTag(
  db: Db,
  { userId, tagId, now = new Date() }: { userId: string; tagId: string; now?: Date }
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockTag(tx, userId, tagId);
    const noteIds = (await tx.select({ id: noteTags.noteId }).from(noteTags).where(eq(noteTags.tagId, tagId))).map(
      (r) => r.id
    );
    await bumpNoteVersions(tx, noteIds, now);
    await tx.delete(tags).where(eq(tags.id, tagId));
  });
}
