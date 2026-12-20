import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { NotFoundError, listDeckNames } from "@/lib/data/notes";
import { getStudyQueue } from "@/lib/data/study";
import { StudySession } from "@/app/study/StudySession";
import { getStudySigns } from "@/app/study/signs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home");
  return { title: `${t("dueToday")} · ขึ้นใจ` };
}

/** A Study Session for one Deck and all its Subdecks. */
export default async function StudyPage({ params }: PageProps<"/decks/[deckId]/study">) {
  const user = await requireUser();
  const { deckId } = await params;
  if (!z.uuid().safeParse(deckId).success) notFound();

  const db = getDb();
  // Both at once: the queue refuses a Deck that isn't the User's anyway.
  let decks, queue;
  try {
    [decks, queue] = await Promise.all([
      listDeckNames(db, user.id),
      getStudyQueue(db, { userId: user.id, timeZone: user.timeZone, now: new Date(), deckId }),
    ]);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const deck = decks.find((d) => d.id === deckId);
  if (!deck) notFound();

  const signs = await getStudySigns();

  return (
    <StudySession
      deck={{ id: deck.id, fullName: deck.fullName }}
      deckNames={Object.fromEntries(decks.map((d) => [d.id, d.fullName]))}
      initialQueue={queue}
      signs={signs}
    />
  );
}
