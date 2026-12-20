import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/shell/AppShell";
import { getSignTranslations } from "@/lib/i18n/sign";
import { appPaths, chatFromSegments } from "@/lib/paths";
import { DemoAssistantPanel, DemoChatRail } from "../../_components/screens";
import { demoShell } from "../../_components/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assistant");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/** The same paths as the app's Assistant page, under /demo. */
export default async function DemoAssistantPage({ params, searchParams }: PageProps<"/demo/assistant/[[...chat]]">) {
  const old = (await searchParams).chat;
  if (typeof old === "string") permanentRedirect(appPaths("/demo").assistant(old));
  const chat = chatFromSegments((await params).chat);
  if (chat === undefined) notFound();
  const requested = chat ?? undefined;
  const sign = await getSignTranslations("assistant");
  return (
    <AppShell
      current="assistant"
      {...demoShell}
      railExtra={<DemoChatRail requested={requested} />}
      panel={<DemoAssistantPanel requested={requested} title={sign("title")} />}
    >
      {null}
    </AppShell>
  );
}
