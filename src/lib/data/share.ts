import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { cards, decks, media, notes, noteTags, shareLinks, tags, users } from "@/db/schema";
import {
  DECK_NAME_SEPARATOR,
  buildFullNames,
  cardOrdsFor,
  deckAndSubdeckIds,
  isMediaFileName,
  newCardSchedule,
  normalizeTagNames,
  type NoteFields,
  type NoteType,
} from "@/lib/core";
import type { MediaStore } from "@/lib/media/storage";
import { ensureDeckPath } from "./decks";
import { NotFoundError, prepareFields } from "./notes";

/** 18 random bytes as base64url (24 characters). Web Crypto, so this module also runs in the demo's browser database. */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** A Share Link that is off, gone, or not a link at all. */
export class ShareLinkError extends Error {}

/** The Deck's Share Link token while it is on, or null. */
export async function getShareToken(
  db: Db,
  { userId, deckId }: { userId: string; deckId: string }
): Promise<string | null> {
  const [link] = await db
    .select({ token: shareLinks.token, enabled: shareLinks.enabled })
    .from(shareLinks)
    .where(and(eq(shareLinks.deckId, deckId), eq(shareLinks.userId, userId)));
  return link?.enabled ? link.token : null;
}

/**
 * Turns on the Deck's Share Link and returns its token. A Deck has one link:
 * turning it on again brings back the same one, so links already sent work again.
 */
export async function shareDeck(db: Db, { userId, deckId }: { userId: string; deckId: string }): Promise<string> {
  const [deck] = await db
    .select({ id: decks.id })
    .from(decks)
    .where(and(eq(decks.id, deckId), eq(decks.userId, userId)));
  if (!deck) throw new NotFoundError("Deck not found.");
  const [link] = await db
    .insert(shareLinks)
    .values({ userId, deckId, token: randomToken() })
    .onConflictDoUpdate({ target: shareLinks.deckId, set: { enabled: true } })
    .returning({ token: shareLinks.token });
  return link.token;
}

/** Turns the Deck's Share Link off: opening it then says it is off, and nothing is copied. */
export async function stopSharingDeck(db: Db, { userId, deckId }: { userId: string; deckId: string }): Promise<void> {
  await db
    .update(shareLinks)
    .set({ enabled: false })
    .where(and(eq(shareLinks.deckId, deckId), eq(shareLinks.userId, userId)));
}

/** What a Share Link offers: the Deck's name, who shares it, and how much is in it. */
export type SharedDeck = {
  deckName: string;
  ownerId: string;
  ownerName: string;
  noteCount: number;
  subdeckCount: number;
};

async function openLink(db: Db, token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw new ShareLinkError("Not a Share Link.");
  const [link] = await db
    .select({ id: shareLinks.id, deckId: shareLinks.deckId, userId: shareLinks.userId, enabled: shareLinks.enabled })
    .from(shareLinks)
    .where(eq(shareLinks.token, token));
  if (!link?.enabled) throw new ShareLinkError("This Share Link is off or gone.");
  const ownerDecks = await db
    .select({ id: decks.id, parentId: decks.parentId, name: decks.name })
    .from(decks)
    .where(eq(decks.userId, link.userId));
  const ids = deckAndSubdeckIds(ownerDecks, link.deckId);
  return { link, ownerDecks, ids };
}

/** The Deck behind a Share Link that is on (throws ShareLinkError otherwise). */
export async function getSharedDeck(db: Db, token: string): Promise<SharedDeck> {
  const { link, ownerDecks, ids } = await openLink(db, token);
  const [[{ n }], [owner]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(notes)
      .where(inArray(notes.deckId, ids)),
    db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, link.userId)),
  ]);
  return {
    deckName: ownerDecks.find((d) => d.id === link.deckId)?.name ?? "",
    ownerId: link.userId,
    ownerName: owner?.name ?? owner?.email.split("@")[0] ?? "",
    noteCount: n,
    subdeckCount: ids.length - 1,
  };
}

const CHUNK = 500;
const chunks = <T>(list: T[]) =>
  Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

/** Runs the tasks a few at a time (Storage copies take a round trip each). */
async function inParallel<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += limit) await Promise.all(items.slice(i, i + limit).map(task));
}

/** Bare picture names in a field's HTML (after cleaning, only images carry a src). */
function pictureNames(fields: NoteFields): string[] {
  return Object.values(fields).flatMap((html) =>
    [...(html ?? "").matchAll(/\bsrc="([^"]+)"/g)].map((m) => m[1]).filter(isMediaFileName)
  );
}

/**
 * Copies the Deck behind a Share Link into the User's own Decks: the Deck
 * with its Subdecks (as a new top-level Deck, "Name (2)" when the name is
 * taken), every Note with its Tags and pictures, and new Cards. No Review
 * Log and no link back (CONTEXT.md: each use makes a separate copy).
 */
export async function copySharedDeck(
  db: Db,
  store: MediaStore,
  { token, userId, now = new Date() }: { token: string; userId: string; now?: Date }
): Promise<{ deckId: string; fullName: string; noteCount: number }> {
  const { link, ownerDecks, ids } = await openLink(db, token);
  if (link.userId === userId) throw new ShareLinkError("This is your own Deck.");

  const ownerNames = buildFullNames(ownerDecks);
  const rootFull = ownerNames.get(link.deckId) ?? "";
  const rootName = rootFull.split(DECK_NAME_SEPARATOR).at(-1) ?? rootFull;

  const noteRows = await db
    .select({
      id: notes.id,
      deckId: notes.deckId,
      noteType: notes.noteType,
      fields: notes.fields,
      createdAt: notes.createdAt,
    })
    .from(notes)
    .where(inArray(notes.deckId, ids))
    .orderBy(notes.createdAt, notes.id);
  const tagRows =
    noteRows.length === 0
      ? []
      : await db
          .select({ noteId: noteTags.noteId, name: tags.name })
          .from(noteTags)
          .innerJoin(tags, eq(tags.id, noteTags.tagId))
          .where(
            inArray(
              noteTags.noteId,
              noteRows.map((n) => n.id)
            )
          );

  // Pictures first (Storage isn't part of the transaction): copy each into the User's folder once.
  const names = [...new Set(noteRows.flatMap((n) => pictureNames(n.fields)))];
  if (names.length > 0) {
    const [theirs, mine] = await Promise.all([
      db
        .select()
        .from(media)
        .where(and(eq(media.userId, link.userId), inArray(media.fileName, names))),
      db
        .select({ fileName: media.fileName })
        .from(media)
        .where(and(eq(media.userId, userId), inArray(media.fileName, names))),
    ]);
    const have = new Set(mine.map((m) => m.fileName));
    const missing = theirs.filter((x) => !have.has(x.fileName));
    await inParallel(missing, 8, (m) => store.copy(m.storagePath, `${userId}/${m.fileName}`));
    if (missing.length > 0) {
      await db
        .insert(media)
        .values(
          missing.map((m) => ({
            userId,
            sha256: m.sha256,
            fileName: m.fileName,
            mimeType: m.mimeType,
            size: m.size,
            storagePath: `${userId}/${m.fileName}`,
          }))
        )
        .onConflictDoNothing();
    }
  }

  return db.transaction(async (tx) => {
    // A free top-level name: "Japanese", else "Japanese (2)", "Japanese (3)"…
    const mine = await tx
      .select({ name: decks.name })
      .from(decks)
      .where(and(eq(decks.userId, userId), sql`${decks.parentId} is null`));
    const taken = new Set(mine.map((d) => d.name.toLocaleLowerCase()));
    let name = rootName;
    for (let n = 2; taken.has(name.toLocaleLowerCase()); n++) name = `${rootName} (${n})`;

    // The same tree under the new name: the owner's "A::B::Shared::Verbs" becomes "Shared::Verbs".
    const deckFor = new Map<string, string>();
    for (const id of ids) {
      const relative = (ownerNames.get(id) ?? "").slice(rootFull.length);
      const { deck } = await ensureDeckPath(tx, userId, `${name}${relative}`);
      deckFor.set(id, deck.id);
    }

    // The User's Tags, found or created once for the whole copy ("leech" is study history: left out).
    const tagsOf = new Map<string, string[]>();
    for (const t of tagRows) tagsOf.set(t.noteId, [...(tagsOf.get(t.noteId) ?? []), t.name]);
    const wanted = normalizeTagNames(tagRows.map((t) => t.name)).filter((t) => t.toLocaleLowerCase() !== "leech");
    const tagId = new Map<string, string>();
    if (wanted.length > 0) {
      const existing = await tx
        .select({ id: tags.id, name: tags.name })
        .from(tags)
        .where(
          and(
            eq(tags.userId, userId),
            inArray(
              sql`lower(${tags.name})`,
              wanted.map((t) => t.toLocaleLowerCase())
            )
          )
        );
      for (const t of existing) tagId.set(t.name.toLocaleLowerCase(), t.id);
      const fresh = wanted.filter((t) => !tagId.has(t.toLocaleLowerCase()));
      if (fresh.length > 0) {
        const made = await tx
          .insert(tags)
          .values(fresh.map((name) => ({ userId, name })))
          .onConflictDoUpdate({ target: [tags.userId, tags.name], set: { name: sql`excluded.name` } })
          .returning({ id: tags.id, name: tags.name });
        for (const t of made) tagId.set(t.name.toLocaleLowerCase(), t.id);
      }
    }

    // Notes, Cards and Tags in batches. Each Note is a millisecond apart, so the
    // new Cards come up in the owner's order (New Cards are studied by due time).
    const rows = noteRows.map((n, i) => {
      const at = new Date(now.getTime() + i);
      const noteType = n.noteType as NoteType;
      const prepared = prepareFields(noteType, n.fields);
      return {
        note: {
          id: crypto.randomUUID(),
          userId,
          deckId: deckFor.get(n.deckId)!,
          noteType,
          fields: prepared.fields,
          firstFieldText: prepared.firstFieldText,
          createdAt: at,
          updatedAt: at,
        },
        ords: cardOrdsFor(noteType, prepared.fields),
        at,
        tagIds: [...new Set((tagsOf.get(n.id) ?? []).flatMap((t) => tagId.get(t.toLocaleLowerCase()) ?? []))],
      };
    });
    for (const part of chunks(rows)) {
      await tx.insert(notes).values(part.map((r) => r.note));
      await tx
        .insert(cards)
        .values(
          part.flatMap((r) =>
            r.ords.map((ord) => ({ ...newCardSchedule(r.at), userId, noteId: r.note.id, ord, createdAt: r.at }))
          )
        );
      const links = part.flatMap((r) => r.tagIds.map((id) => ({ noteId: r.note.id, tagId: id })));
      if (links.length > 0) await tx.insert(noteTags).values(links).onConflictDoNothing();
    }

    await tx
      .update(shareLinks)
      .set({ copies: sql`${shareLinks.copies} + 1` })
      .where(eq(shareLinks.id, link.id));
    return { deckId: deckFor.get(link.deckId)!, fullName: name, noteCount: noteRows.length };
  });
}
