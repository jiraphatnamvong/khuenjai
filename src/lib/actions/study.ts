import { z } from "zod";
import { RATINGS, type DeckTreeNode, type NoteFields, type NoteType, type Rating } from "@/lib/core";
import { getDeckTree, type DeckWithCounts } from "@/lib/data/decks";
import { NotFoundError, getNoteForEdit } from "@/lib/data/notes";
import { UndoError, getStudyQueue, recordReview, undoReview, type StudyCard } from "@/lib/data/study";
import type { ActionContext } from "./context";

// Like the Note actions: never redirect from here, so a lapsed session shows a
// message instead of throwing the Study Session away.

export type QueueResult =
  | { ok: true; queue: StudyCard[] }
  | { ok: false; error: "signed-out" | "not-found" | "failed" };

export type NextDeck = { id: string; fullName: string; name: string; count: number };
export type ArriveInfo = { dueTomorrow: number; next: NextDeck | null };
export type EditableNote = { id: string; noteType: NoteType; fields: NoteFields; deckName: string; tags: string[] };

/** Anki keeps at most a minute of thinking time per answer. */
const MAX_DURATION_MS = 60_000;

const reviewInput = z.object({
  deckId: z.uuid(),
  cardId: z.uuid(),
  rating: z.number().int().refine((r): r is Rating => (RATINGS as readonly number[]).includes(r)),
  durationMs: z.number().int().min(0).nullable(),
});
export type ReviewInput = z.input<typeof reviewInput>;

const undoInput = z.object({ deckId: z.uuid(), reviewLogId: z.uuid() });
export type UndoReviewInput = z.input<typeof undoInput>;

function find(nodes: DeckTreeNode<DeckWithCounts>[], id: string): DeckTreeNode<DeckWithCounts> | undefined {
  for (const node of nodes) {
    if (node.deck.id === id) return node;
    const inner = find(node.children, id);
    if (inner) return inner;
  }
  return undefined;
}

/** The Study Session's actions (src/app/study/actions.ts on the server). */
export function studyHandlers({ db, getUser, revalidate }: ActionContext) {
  return {
    /** Saves one Rating, then returns the Deck's queue as it is now (learning Cards come back in it) and the Review's id for Undo. */
    async review(
      input: ReviewInput
    ): Promise<(QueueResult & { ok: false }) | { ok: true; queue: StudyCard[]; reviewLogId: string }> {
      const user = await getUser();
      if (!user) return { ok: false, error: "signed-out" };
      const parsed = reviewInput.safeParse(input);
      if (!parsed.success) return { ok: false, error: "failed" };
      const { deckId, cardId, rating, durationMs } = parsed.data;
      try {
        const now = new Date();
        const { reviewLogId } = await recordReview(db, {
          userId: user.id,
          now,
          cardId,
          rating: rating as Rating,
          durationMs: durationMs === null ? null : Math.min(durationMs, MAX_DURATION_MS),
        });
        revalidate("/decks");
        return {
          ok: true,
          queue: await getStudyQueue(db, { userId: user.id, timeZone: user.timeZone, now, deckId }),
          reviewLogId,
        };
      } catch (error) {
        if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
        console.error(error);
        return { ok: false, error: "failed" };
      }
    },

    /** Undoes a Rating (the Card's latest), then returns the Deck's queue with that Card back in it. */
    async undoReview(input: UndoReviewInput): Promise<QueueResult | { ok: false; error: "cannot-undo" }> {
      const user = await getUser();
      if (!user) return { ok: false, error: "signed-out" };
      const parsed = undoInput.safeParse(input);
      if (!parsed.success) return { ok: false, error: "failed" };
      try {
        await undoReview(db, { userId: user.id, reviewLogId: parsed.data.reviewLogId });
        revalidate("/decks");
        return {
          ok: true,
          queue: await getStudyQueue(db, {
            userId: user.id,
            timeZone: user.timeZone,
            now: new Date(),
            deckId: parsed.data.deckId,
          }),
        };
      } catch (error) {
        if (error instanceof UndoError) return { ok: false, error: "cannot-undo" };
        if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
        console.error(error);
        return { ok: false, error: "failed" };
      }
    },

    /** The Deck's queue as it is now, after a failed save or when a learning Card may have come Due. */
    async queue(deckId: string): Promise<QueueResult> {
      const user = await getUser();
      if (!user) return { ok: false, error: "signed-out" };
      if (!z.uuid().safeParse(deckId).success) return { ok: false, error: "not-found" };
      try {
        return {
          ok: true,
          queue: await getStudyQueue(db, { userId: user.id, timeZone: user.timeZone, now: new Date(), deckId }),
        };
      } catch (error) {
        if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
        console.error(error);
        return { ok: false, error: "failed" };
      }
    },

    /** For the end of the line: what falls Due tomorrow here, and the next Deck with Cards left today. */
    async arrive(deckId: string): Promise<ArriveInfo | null> {
      const user = await getUser();
      if (!user || !z.uuid().safeParse(deckId).success) return null;
      const tree = await getDeckTree(db, { userId: user.id, timeZone: user.timeZone, now: new Date() });
      const here = find(tree, deckId);
      const root = tree.find((n) => n === here || find(n.children, deckId));
      const next = tree.find((n) => n !== root && n.deck.counts.new + n.deck.counts.learning + n.deck.counts.due > 0);
      return {
        dueTomorrow: here?.deck.dueTomorrow ?? 0,
        next: next
          ? {
              id: next.deck.id,
              fullName: next.fullName,
              name: next.deck.name,
              count: next.deck.counts.new + next.deck.counts.learning + next.deck.counts.due,
            }
          : null,
      };
    },

    /** One Note for the Study Session's edit panel: its fields, Deck and Tags. */
    async noteForEdit(
      noteId: string
    ): Promise<{ ok: true; note: EditableNote } | { ok: false; error: "signed-out" | "not-found" }> {
      const user = await getUser();
      if (!user) return { ok: false, error: "signed-out" };
      if (!z.uuid().safeParse(noteId).success) return { ok: false, error: "not-found" };
      try {
        const note = await getNoteForEdit(db, { userId: user.id, noteId });
        return {
          ok: true,
          note: { id: note.id, noteType: note.noteType, fields: note.fields, deckName: note.deckName, tags: note.tags },
        };
      } catch (error) {
        if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
        throw error;
      }
    },
  };
}
