import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { CardState, studyDay, wantsProduction } from "@/lib/core";
import { NotFoundError, getNoteForEdit, listDeckNames, listTagNames } from "@/lib/data/notes";
import { getSignTranslations } from "@/lib/i18n/sign";
import { NoteEditor, type CardStatus } from "../NoteEditor";
import { NoteTopBar } from "../NoteTopBar";
import s from "../notes.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("note");
  return { title: `${t("editTitle")} · ขึ้นใจ` };
}

/** Only our own relative paths, so ?from= can't send anyone to another site. */
function safeReturnTo(from: string | string[] | undefined): string {
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("//") && !from.startsWith("/\\") ? from : "/";
}

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function EditNotePage({ params, searchParams }: PageProps<"/notes/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const returnTo = safeReturnTo((await searchParams).from);

  const db = getDb();
  let note, decks, tagNames;
  try {
    [note, decks, tagNames] = await Promise.all([
      getNoteForEdit(db, { userId: user.id, noteId: id }),
      listDeckNames(db, user.id),
      listTagNames(db, user.id),
    ]);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const t = await getTranslations("note");
  const sign = await getSignTranslations("note");

  // Each Card's status, in the User's study days (a new day starts at 4:00).
  const today = studyDay(new Date(), user.timeZone);
  const cards: CardStatus[] = note.cards.map((card) => {
    let status: string;
    if (card.suspended) status = t("cardSuspended");
    else if (card.state === CardState.New) status = t("cardNew");
    else if (card.due < today.end) status = t("cardDueToday");
    else status = t("cardDueIn", { days: Math.floor((card.due.getTime() - today.end.getTime()) / DAY_MS) + 1 });
    return { ord: card.ord, status };
  });

  return (
    <main className={s.page}>
      <NoteTopBar title={sign("editTitle")} closeHref={returnTo} closeLabel={t("close")} />
      <NoteEditor
        mode={{
          kind: "edit",
          noteId: note.id,
          cards,
          returnTo,
          hadProduction: note.noteType === "vocabulary" && wantsProduction(note.fields),
        }}
        decks={decks.map((d) => d.fullName)}
        tagNames={tagNames}
        initial={{ deckName: note.deckName, noteType: note.noteType, fields: note.fields, tags: note.tags }}
      />
    </main>
  );
}
