import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getStudySigns } from "@/app/study/signs";
import { DemoStudy } from "../../../_components/screens";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home");
  return { title: `${t("dueToday")} · ขึ้นใจ` };
}

export default async function DemoStudyPage({ params }: PageProps<"/demo/decks/[deckId]/study">) {
  const { deckId } = await params;
  if (!z.uuid().safeParse(deckId).success) notFound();
  return <DemoStudy deckId={deckId} signs={await getStudySigns()} />;
}
