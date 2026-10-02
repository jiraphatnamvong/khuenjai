import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { NotFoundError, listDeckNames } from "@/lib/data/notes";
import { getStudyQueue } from "@/lib/data/study";
import { getSignTranslations } from "@/lib/i18n/sign";
import { StudySession, type StudySigns } from "../StudySession";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home");
  return { title: `${t("dueToday")} · ขึ้นใจ` };
}

/** A Study Session for one Deck and all its Subdecks. */
export default async function StudyPage({ params }: PageProps<"/study/[deckId]">) {
  const user = await requireUser();
  const { deckId } = await params;
  if (!z.uuid().safeParse(deckId).success) notFound();

  const db = getDb();
  const decks = await listDeckNames(db, user.id);
  const deck = decks.find((d) => d.id === deckId);
  if (!deck) notFound();

  let queue;
  try {
    queue = await getStudyQueue(db, { userId: user.id, timeZone: user.timeZone, now: new Date(), deckId });
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const study = await getSignTranslations("study");
  const home = await getSignTranslations("home");
  const signs: StudySigns = {
    showAnswer: study("showAnswer"),
    again: study("again"),
    hard: study("hard"),
    good: study("good"),
    easy: study("easy"),
    arrived: study("arrived"),
    studied: study("studied"),
    // The next Deck is only known at the end; the client fills in its name.
    studyNext: home("studyDeck", { deck: "{deck}" }),
  };

  return (
    <StudySession
      deck={{ id: deck.id, fullName: deck.fullName }}
      deckNames={Object.fromEntries(decks.map((d) => [d.id, d.fullName]))}
      initialQueue={queue}
      signs={signs}
    />
  );
}
