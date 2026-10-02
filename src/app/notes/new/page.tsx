import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { listDeckNames, listTagNames } from "@/lib/data/notes";
import { getSignTranslations } from "@/lib/i18n/sign";
import { NoteEditor } from "../NoteEditor";
import { NoteTopBar } from "../NoteTopBar";
import s from "../notes.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("note");
  return { title: `${t("addTitle")} · ขึ้นใจ` };
}

/** Add: opens with the first Deck and Vocabulary; the browser then restores the last choices. */
export default async function AddNotePage() {
  const user = await requireUser();
  const db = getDb();
  const [decks, tagNames] = await Promise.all([listDeckNames(db, user.id), listTagNames(db, user.id)]);
  const t = await getTranslations("note");
  const sign = await getSignTranslations("note");

  return (
    <main className={s.page}>
      <NoteTopBar title={sign("addTitle")} closeHref="/" closeLabel={t("close")} />
      <NoteEditor
        mode={{ kind: "add" }}
        decks={decks.map((d) => d.fullName)}
        tagNames={tagNames}
        initial={{ deckName: decks[0]?.fullName ?? "", noteType: "vocabulary", fields: {}, tags: [] }}
      />
    </main>
  );
}
