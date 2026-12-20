import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/shell/AppShell";
import { getSignTranslations } from "@/lib/i18n/sign";
import { DemoAssistantPanel, DemoChatRail } from "../_components/screens";
import { demoShell } from "../_components/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assistant");
  return { title: `${t("title")} · ขึ้นใจ` };
}

export default async function DemoAssistantPage({ searchParams }: PageProps<"/demo/assistant">) {
  const chat = (await searchParams).chat;
  const requested = typeof chat === "string" ? chat : undefined;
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
