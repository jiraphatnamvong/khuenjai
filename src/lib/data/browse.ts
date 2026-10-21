import { and, asc, count, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db";
import { cards, decks, notes, noteTags, shareLinks, tags } from "@/db/schema";
import {
  BROWSE_PAGE_SIZE,
  MAX_BULK_NOTES,
  CardState,
  LEECH_TAG,
  buildDeckTree,
  buildFullNames,
  deckAndSubdeckIds,
  fieldText,
  firstField,
  normalizeTagNames,
  parseBrowseSearch,
  studyDay,
  type BrowseSort,
  type DeckTreeNode,
  type NoteType,
  type SearchTerm,
} from "@/lib/core";
import { ensureDeckPath } from "./decks";
import { bumpNoteVersions } from "./tags";

export { BROWSE_PAGE_SIZE, BROWSE_SORTS, MAX_BULK_NOTES, type BrowseSort } from "@/lib/core";

/** A Note's status in the list, from its Cards: Suspended (all of them), Due today, New, or Due in n days. */
export type NoteStatus = { kind: "suspended" } | { kind: "due" } | { kind: "new" } | { kind: "later"; days: number };

export type BrowseRow = {
  id: string;
  noteType: NoteType;
  /** Plain text of the first field (Word or Front). */
  word: string;
  /** Plain text of the meaning: Meaning (Thai), else Meaning, for Vocabulary; Back otherwise. */
  meaning: string;
  deckId: string;
  deckName: string;
  tags: string[];
  status: NoteStatus;
  isLeech: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MEANING_MAX = 160;

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function meaningOf(noteType: NoteType, fields: Record<string, string | undefined>): string {
  const text =
    noteType === "vocabulary" ? fieldText(fields.meaning_th) || fieldText(fields.meaning) : fieldText(fields.back);
  return text.length > MEANING_MAX ? `${text.slice(0, MEANING_MAX - 1)}…` : text;
}

/** The SQL condition for one search term. `deckIdsFor` resolves a Deck name to it and its Subdecks. */
function termCondition(
  term: SearchTerm,
  { userId, dayEnd, deckIdsFor }: { userId: string; dayEnd: Date; deckIdsFor: (name: string) => string[] }
): SQL {
  let condition: SQL;
  switch (term.kind) {
    case "text": {
      const pattern = `%${escapeLike(term.value)}%`;
      condition = sql`exists (select 1 from jsonb_each_text(${notes.fields}) f
        where f.key <> 'add_production' and regexp_replace(f.value, '<[^>]*>', '', 'g') ilike ${pattern})`;
      break;
    }
    case "deck": {
      const ids = deckIdsFor(term.value);
      condition = ids.length > 0 ? inArray(notes.deckId, ids) : sql`false`;
      break;
    }
    case "tag": {
      const name = term.value.toLocaleLowerCase();
      condition = sql`exists (select 1 from ${noteTags} nt join ${tags} t on t.id = nt.tag_id
        where nt.note_id = ${notes.id} and t.user_id = ${userId}
        and (lower(t.name) = ${name} or lower(t.name) like ${`${escapeLike(name)}::%`}))`;
      break;
    }
    case "is": {
      const which =
        term.value === "new"
          ? sql`c.state = ${CardState.New}`
          : term.value === "due"
            ? sql`c.state <> ${CardState.New} and not c.suspended and c.due < ${dayEnd.toISOString()}`
            : sql`c.suspended`;
      condition = sql`exists (select 1 from ${cards} c where c.note_id = ${notes.id} and ${which})`;
      break;
    }
  }
  return term.negate ? sql`not (${condition})` : condition;
}

/**
 * Browse: the User's Notes matching a search in Anki's syntax (see
 * browse-search.ts), one row per Note with its Deck, Tags and status, paged.
 */
export async function browseNotes(
  db: Db,
  {
    userId,
    query,
    sort = "added",
    limit = BROWSE_PAGE_SIZE,
    offset = 0,
    timeZone,
    now = new Date(),
  }: {
    userId: string;
    query: string;
    sort?: BrowseSort;
    limit?: number;
    offset?: number;
    timeZone: string;
    now?: Date;
  }
): Promise<{ total: number; rows: BrowseRow[] }> {
  const today = studyDay(now, timeZone);
  // The Decks are needed first only when the search names one; otherwise they load with the rows.
  const terms = parseBrowseSearch(query);
  const decksLoaded = db
    .select({ id: decks.id, parentId: decks.parentId, name: decks.name })
    .from(decks)
    .where(eq(decks.userId, userId))
    .then((rows) => rows);
  const deckIdsFor = (deckRows: Awaited<typeof decksLoaded>) => {
    const fullNames = buildFullNames(deckRows);
    return (name: string) => {
      const key = name
        .split("::")
        .map((p) => p.trim())
        .join("::")
        .toLocaleLowerCase();
      const found = deckRows.find((d) => fullNames.get(d.id)?.toLocaleLowerCase() === key);
      return found ? deckAndSubdeckIds(deckRows, found.id) : [];
    };
  };
  const lookup = terms.some((t) => t.kind === "deck") ? deckIdsFor(await decksLoaded) : () => [];

  const where = and(
    eq(notes.userId, userId),
    ...terms.map((term) => termCondition(term, { userId, dayEnd: today.end, deckIdsFor: lookup }))
  );

  // Each Note's Cards, summed up: how many, how many suspended, the soonest review Due, and any New left.
  const agg = db
    .select({
      noteId: cards.noteId,
      cardCount: sql<number>`count(*)`.mapWith(Number).as("card_count"),
      suspendedCount: sql<number>`count(*) filter (where ${cards.suspended})`.mapWith(Number).as("suspended_count"),
      nextDue: sql<Date | null>`min(${cards.due}) filter (where not ${cards.suspended} and ${cards.state} <> ${CardState.New})`.as(
        "next_due"
      ),
      hasNew: sql<boolean>`coalesce(bool_or(not ${cards.suspended} and ${cards.state} = ${CardState.New}), false)`.as(
        "has_new"
      ),
    })
    .from(cards)
    .where(eq(cards.userId, userId))
    .groupBy(cards.noteId)
    .as("agg");

  const order =
    sort === "word"
      ? [sql`lower(${notes.firstFieldText})`, asc(notes.id)]
      : sort === "due"
        ? [sql`${agg.nextDue} asc nulls last`, desc(notes.createdAt), asc(notes.id)]
        : [desc(notes.createdAt), desc(notes.id)];

  const take = Math.min(Math.max(Math.trunc(limit) || BROWSE_PAGE_SIZE, 1), MAX_BULK_NOTES);
  const skip = Math.max(Math.trunc(offset) || 0, 0);
  const [[{ total }], rows, deckRows] = await Promise.all([
    db.select({ total: count() }).from(notes).where(where),
    db
      .select({
        id: notes.id,
        noteType: notes.noteType,
        fields: notes.fields,
        deckId: notes.deckId,
        cardCount: agg.cardCount,
        suspendedCount: agg.suspendedCount,
        nextDue: agg.nextDue,
        hasNew: agg.hasNew,
        // The Note's Tags in the same query, not a second round trip.
        tagNames: sql<string[]>`coalesce((select array_agg(t.name) from ${noteTags} nt
          join ${tags} t on t.id = nt.tag_id where nt.note_id = ${notes.id}), '{}')`,
      })
      .from(notes)
      .leftJoin(agg, eq(agg.noteId, notes.id))
      .where(where)
      .orderBy(...order)
      .limit(take)
      .offset(skip),
    decksLoaded,
  ]);
  const fullNames = buildFullNames(deckRows);

  return {
    total,
    rows: rows.map((r) => {
      const noteTagList = [...(r.tagNames ?? [])].sort((a, b) => a.localeCompare(b));
      // The aggregate comes back as text when it isn't mapped by a column; normalize to a Date.
      const nextDue = r.nextDue ? new Date(r.nextDue) : null;
      let status: NoteStatus;
      if ((r.cardCount ?? 0) > 0 && r.suspendedCount === r.cardCount) status = { kind: "suspended" };
      else if (nextDue && nextDue < today.end) status = { kind: "due" };
      else if (r.hasNew) status = { kind: "new" };
      else if (nextDue) status = { kind: "later", days: Math.floor((nextDue.getTime() - today.end.getTime()) / DAY_MS) + 1 };
      else status = { kind: "new" };
      return {
        id: r.id,
        noteType: r.noteType,
        word: fieldText(r.fields[firstField(r.noteType)]),
        meaning: meaningOf(r.noteType, r.fields),
        deckId: r.deckId,
        deckName: fullNames.get(r.deckId) ?? "",
        tags: noteTagList,
        status,
        isLeech: noteTagList.some((t) => t.toLocaleLowerCase() === LEECH_TAG),
      };
    }),
  };
}

export type BrowseDeck = {
  id: string;
  name: string;
  fullName: string;
  parentId: string | null;
  depth: number;
  /** Notes in this Deck and all its Subdecks. */
  noteCount: number;
  hasChildren: boolean;
  /** The Deck's Share Link token while the link is on. */
  shareToken: string | null;
  newPerDay: number;
  reviewsPerDay: number;
  /** Vocabulary Notes in this Deck get a Production Card. */
  production: boolean;
  /** Vocabulary Notes in this Deck itself (not its Subdecks), and how many of them have Production ticked. */
  vocabularyNotes: number;
  productionNotes: number;
};
export type BrowseTag = { id: string; name: string; noteCount: number };

/** The Browse sidebar: every Deck in tree order with its Note count (Subdecks included), and every Tag. */
export async function browseSidebar(db: Db, userId: string): Promise<{ decks: BrowseDeck[]; tags: BrowseTag[] }> {
  const [deckRows, ownCounts, tagRows] = await Promise.all([
    db
      .select({
        id: decks.id,
        parentId: decks.parentId,
        name: decks.name,
        newPerDay: decks.newPerDay,
        reviewsPerDay: decks.reviewsPerDay,
        production: decks.production,
        shareToken: sql<string | null>`case when ${shareLinks.enabled} then ${shareLinks.token} end`,
      })
      .from(decks)
      .leftJoin(shareLinks, eq(shareLinks.deckId, decks.id))
      .where(eq(decks.userId, userId)),
    db
      .select({
        deckId: notes.deckId,
        n: count(),
        vocabulary: sql<number>`count(*) filter (where ${notes.noteType} = 'vocabulary')`.mapWith(Number),
        // wantsProduction in SQL: any text or picture once the tags are gone.
        production: sql<number>`count(*) filter (where ${notes.noteType} = 'vocabulary' and (
          btrim(regexp_replace(coalesce(${notes.fields}->>'add_production', ''), '<[^>]*>|&nbsp;', '', 'g')) <> ''
          or ${notes.fields}->>'add_production' ilike '%<img%'))`.mapWith(Number),
      })
      .from(notes)
      .where(eq(notes.userId, userId))
      .groupBy(notes.deckId),
    db
      .select({ id: tags.id, name: tags.name, noteCount: sql<number>`count(${noteTags.noteId})`.mapWith(Number) })
      .from(tags)
      .leftJoin(noteTags, eq(noteTags.tagId, tags.id))
      .where(eq(tags.userId, userId))
      .groupBy(tags.id, tags.name),
  ]);

  const own = new Map(ownCounts.map((r) => [r.deckId, r]));
  const result: BrowseDeck[] = [];
  const walk = (nodes: DeckTreeNode<(typeof deckRows)[number]>[]): number => {
    let sum = 0;
    for (const node of nodes) {
      const index = result.length;
      result.push({
        id: node.deck.id,
        name: node.deck.name,
        fullName: node.fullName,
        parentId: node.deck.parentId,
        depth: node.depth,
        noteCount: 0,
        hasChildren: node.children.length > 0,
        shareToken: node.deck.shareToken ?? null,
        newPerDay: node.deck.newPerDay,
        reviewsPerDay: node.deck.reviewsPerDay,
        production: node.deck.production,
        vocabularyNotes: own.get(node.deck.id)?.vocabulary ?? 0,
        productionNotes: own.get(node.deck.id)?.production ?? 0,
      });
      const total = (own.get(node.deck.id)?.n ?? 0) + walk(node.children);
      result[index].noteCount = total;
      sum += total;
    }
    return sum;
  };
  walk(buildDeckTree(deckRows));

  return { decks: result, tags: tagRows.sort((a, b) => a.name.localeCompare(b.name)) };
}

/** Only the given Notes that belong to the User. */
async function ownNoteIds(db: Db, userId: string, noteIds: readonly string[]): Promise<string[]> {
  if (noteIds.length === 0) return [];
  const rows = await db
    .select({ id: notes.id })
    .from(notes)
    .where(and(eq(notes.userId, userId), inArray(notes.id, [...noteIds])));
  return rows.map((r) => r.id);
}

/**
 * Moves Notes (and so their Cards) into a Deck by full name, creating it and
 * missing parents. Bumps the moved Notes' versions, and the versions of the
 * Decks they left and joined, so a pending delete Suggestion for one of those
 * Decks sees it changed (ADR 0006). Returns how many moved.
 */
export async function moveNotesToDeck(
  db: Db,
  { userId, noteIds, deckName, now = new Date() }: { userId: string; noteIds: string[]; deckName: string; now?: Date }
): Promise<{ moved: number; deckId: string; deckName: string }> {
  return db.transaction(async (tx) => {
    const { deck, fullName } = await ensureDeckPath(tx, userId, deckName);
    if (noteIds.length === 0) return { moved: 0, deckId: deck.id, deckName: fullName };
    const moving = and(eq(notes.userId, userId), inArray(notes.id, noteIds), ne(notes.deckId, deck.id));
    const from = await tx.selectDistinct({ deckId: notes.deckId }).from(notes).where(moving);
    const moved = await tx
      .update(notes)
      .set({ deckId: deck.id, updatedAt: now, version: sql`${notes.version} + 1` })
      .where(moving)
      .returning({ id: notes.id });
    if (moved.length > 0) {
      await tx
        .update(decks)
        .set({ version: sql`${decks.version} + 1`, updatedAt: now })
        .where(and(eq(decks.userId, userId), inArray(decks.id, [deck.id, ...from.map((f) => f.deckId)])));
    }
    return { moved: moved.length, deckId: deck.id, deckName: fullName };
  });
}

/**
 * Adds and removes Tags on many Notes. Tags match without regard to case and
 * new ones are created; a removed Tag that no Note has any more is deleted.
 * Bumps the versions of Notes whose Tags changed, and of each Tag that gained
 * or lost Notes (a pending delete Suggestion for it then sees it changed).
 * Returns how many Notes changed.
 */
export async function tagNotes(
  db: Db,
  {
    userId,
    noteIds,
    add = [],
    remove = [],
    now = new Date(),
  }: { userId: string; noteIds: string[]; add?: string[]; remove?: string[]; now?: Date }
): Promise<{ changed: number }> {
  const adding = normalizeTagNames(add);
  const removing = normalizeTagNames(remove).map((n) => n.toLocaleLowerCase());
  return db.transaction(async (tx) => {
    const ids = await ownNoteIds(tx, userId, noteIds);
    if (ids.length === 0) return { changed: 0 };
    const changed = new Set<string>();

    for (const name of adding) {
      let [tag] = await tx
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${name})`))
        .limit(1);
      if (!tag) {
        [tag] = await tx
          .insert(tags)
          .values({ userId, name })
          .onConflictDoUpdate({ target: [tags.userId, tags.name], set: { name } })
          .returning({ id: tags.id });
      }
      const added = await tx
        .insert(noteTags)
        .values(ids.map((noteId) => ({ noteId, tagId: tag.id })))
        .onConflictDoNothing()
        .returning({ noteId: noteTags.noteId });
      for (const r of added) changed.add(r.noteId);
      if (added.length > 0) await bumpTagVersion(tx, tag.id);
    }

    if (removing.length > 0) {
      const removed = await tx
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.userId, userId), inArray(sql`lower(${tags.name})`, removing)))
        // Locked, so a Tag being added elsewhere right now isn't deleted from under it.
        .for("update");
      const tagIds = removed.map((t) => t.id);
      if (tagIds.length > 0) {
        const gone = await tx
          .delete(noteTags)
          .where(and(inArray(noteTags.noteId, ids), inArray(noteTags.tagId, tagIds)))
          .returning({ noteId: noteTags.noteId, tagId: noteTags.tagId });
        for (const r of gone) changed.add(r.noteId);
        for (const tagId of new Set(gone.map((r) => r.tagId))) await bumpTagVersion(tx, tagId);
        await tx
          .delete(tags)
          .where(
            and(
              inArray(tags.id, tagIds),
              sql`not exists (select 1 from ${noteTags} nt where nt.tag_id = ${tags.id})`
            )
          );
      }
    }

    await bumpNoteVersions(tx, [...changed], now);
    return { changed: changed.size };
  });
}

async function bumpTagVersion(tx: Db, tagId: string) {
  await tx
    .update(tags)
    .set({ version: sql`${tags.version} + 1` })
    .where(eq(tags.id, tagId));
}

/**
 * Suspends or unsuspends every Card of the given Notes (Anki's Suspend).
 * A schedule change, not a Note edit, so Note versions stay. Returns how many Notes changed.
 */
export async function setNotesSuspended(
  db: Db,
  { userId, noteIds, suspended }: { userId: string; noteIds: string[]; suspended: boolean }
): Promise<{ changed: number }> {
  if (noteIds.length === 0) return { changed: 0 };
  const rows = await db
    .update(cards)
    .set({ suspended })
    .where(and(eq(cards.userId, userId), inArray(cards.noteId, noteIds), ne(cards.suspended, suspended)))
    .returning({ noteId: cards.noteId });
  return { changed: new Set(rows.map((r) => r.noteId)).size };
}

/** Deletes Notes with their Cards and Review Log. Returns how many were deleted. */
export async function deleteNotes(
  db: Db,
  { userId, noteIds }: { userId: string; noteIds: string[] }
): Promise<{ deleted: number }> {
  if (noteIds.length === 0) return { deleted: 0 };
  const rows = await db
    .delete(notes)
    .where(and(eq(notes.userId, userId), inArray(notes.id, noteIds)))
    .returning({ id: notes.id });
  return { deleted: rows.length };
}
