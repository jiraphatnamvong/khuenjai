"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { RATINGS, type DeckTreeNode, type Rating } from "@/lib/core";
import { getDeckTree, type DeckWithCounts } from "@/lib/data/decks";
import { NotFoundError } from "@/lib/data/notes";
import { getStudyQueue, recordReview, type StudyCard } from "@/lib/data/study";

// Like the Note actions: never redirect from here, so a lapsed session shows a
// message instead of throwing the Study Session away.

export type QueueResult =
  | { ok: true; queue: StudyCard[] }
  | { ok: false; error: "signed-out" | "not-found" | "failed" };

/** Anki keeps at most a minute of thinking time per answer. */
const MAX_DURATION_MS = 60_000;

const reviewInput = z.object({
  deckId: z.uuid(),
  cardId: z.uuid(),
  rating: z.number().int().refine((r): r is Rating => (RATINGS as readonly number[]).includes(r)),
  durationMs: z.number().int().min(0).nullable(),
});

/** Saves one Rating, then returns the Deck's queue as it is now (learning Cards come back in it). */
export async function reviewAction(input: z.input<typeof reviewInput>): Promise<QueueResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signed-out" };
  const parsed = reviewInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "failed" };
  const { deckId, cardId, rating, durationMs } = parsed.data;
  try {
    const db = getDb();
    const now = new Date();
    await recordReview(db, {
      userId: user.id,
      now,
      cardId,
      rating: rating as Rating,
      durationMs: durationMs === null ? null : Math.min(durationMs, MAX_DURATION_MS),
    });
    revalidatePath("/");
    return { ok: true, queue: await getStudyQueue(db, { userId: user.id, timeZone: user.timeZone, now, deckId }) };
  } catch (error) {
    if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
    console.error(error);
    return { ok: false, error: "failed" };
  }
}

/** The Deck's queue as it is now, after a failed save or when a learning Card may have come Due. */
export async function queueAction(deckId: string): Promise<QueueResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signed-out" };
  if (!z.uuid().safeParse(deckId).success) return { ok: false, error: "not-found" };
  try {
    return {
      ok: true,
      queue: await getStudyQueue(getDb(), { userId: user.id, timeZone: user.timeZone, now: new Date(), deckId }),
    };
  } catch (error) {
    if (error instanceof NotFoundError) return { ok: false, error: "not-found" };
    console.error(error);
    return { ok: false, error: "failed" };
  }
}

export type NextDeck = { id: string; fullName: string; name: string; count: number };
export type ArriveInfo = { dueTomorrow: number; next: NextDeck | null };

function find(nodes: DeckTreeNode<DeckWithCounts>[], id: string): DeckTreeNode<DeckWithCounts> | undefined {
  for (const node of nodes) {
    if (node.deck.id === id) return node;
    const inner = find(node.children, id);
    if (inner) return inner;
  }
  return undefined;
}

/** For the end of the line: what falls Due tomorrow here, and the next Deck with Cards left today. */
export async function arriveAction(deckId: string): Promise<ArriveInfo | null> {
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(deckId).success) return null;
  const tree = await getDeckTree(getDb(), { userId: user.id, timeZone: user.timeZone, now: new Date() });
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
}
