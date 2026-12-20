import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { wantsProduction } from "@/lib/core";
import { NotFoundError, getNoteForEdit, listDeckNames, listTagNames } from "@/lib/data/notes";
import { getSignTranslations } from "@/lib/i18n/sign";
import { NoteEditor } from "../NoteEditor";
import { NoteTopBar } from "../NoteTopBar";
import { safeReturnPath } from "@/lib/auth/cookies";
import { cardStatuses } from "../note-page";
import s from "../notes.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("note");
  return { title: `${t("editTitle")} · ขึ้นใจ` };
}

export default async function EditNotePage({ params, searchParams }: PageProps<"/notes/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const returnTo = safeReturnPath((await searchParams).from);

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

  const cards = cardStatuses(note.cards, { timeZone: user.timeZone, t });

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
        decks={decks}
        tagNames={tagNames}
        initial={{ deckName: note.deckName, noteType: note.noteType, fields: note.fields, tags: note.tags }}
      />
    </main>
  );
}
