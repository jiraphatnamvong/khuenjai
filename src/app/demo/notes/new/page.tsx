import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NoteTopBar } from "@/app/notes/NoteTopBar";
import s from "@/app/notes/notes.module.css";
import { getSignTranslations } from "@/lib/i18n/sign";
import { DemoNewNote } from "../../_components/screens";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("note");
  return { title: `${t("addTitle")} · ขึ้นใจ` };
}

export default async function DemoAddNotePage() {
  const t = await getTranslations("note");
  const sign = await getSignTranslations("note");
  return (
    <main className={s.page}>
      <NoteTopBar title={sign("addTitle")} closeHref="/demo" closeLabel={t("close")} />
      <DemoNewNote />
    </main>
  );
}
