import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { browseParams } from "@/app/browse/params";
import { Sign } from "@/components/Sign";
import { AppShell } from "@/components/shell/AppShell";
import { getSignTranslations } from "@/lib/i18n/sign";
import { DemoBrowse } from "../_components/screens";
import { demoShell } from "../_components/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("browse");
  return { title: `${t("title")} · ขึ้นใจ` };
}

export default async function DemoBrowsePage({ searchParams }: PageProps<"/demo/browse">) {
  const { q, sort, n } = browseParams(await searchParams);
  const sign = await getSignTranslations("browse");
  return (
    <AppShell current="browse" {...demoShell}>
      <DemoBrowse heading={<Sign {...sign("title")} />} q={q} sort={sort} n={n} />
    </AppShell>
  );
}
