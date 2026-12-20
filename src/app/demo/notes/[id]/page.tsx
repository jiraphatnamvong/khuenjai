import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { NoteTopBar } from "@/app/notes/NoteTopBar";
import { safeReturnPath } from "@/lib/auth/cookies";
import s from "@/app/notes/notes.module.css";
import { getSignTranslations } from "@/lib/i18n/sign";
import { DemoEditNote } from "../../_components/screens";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("note");
  return { title: `${t("editTitle")} · ขึ้นใจ` };
}

export default async function DemoEditNotePage({ params, searchParams }: PageProps<"/demo/notes/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const from = safeReturnPath((await searchParams).from, "/demo");
  // Close stays inside the demo.
  const returnTo = from === "/demo" || from.startsWith("/demo/") || from.startsWith("/demo?") ? from : "/demo";
  const t = await getTranslations("note");
  const sign = await getSignTranslations("note");
  return (
    <main className={s.page}>
      <NoteTopBar title={sign("editTitle")} closeHref={returnTo} closeLabel={t("close")} />
      <DemoEditNote noteId={id} returnTo={returnTo} />
    </main>
  );
}
