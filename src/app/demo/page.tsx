import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/shell/AppShell";
import { getHomeSigns } from "@/app/decks/HomeView";
import { DemoHome, DemoHomeDock } from "./_components/screens";
import { demoShell } from "./_components/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("demo");
  const title = `${t("label")} · ขึ้นใจ KhuenJai`;
  const description = "Try KhuenJai without signing up: study, browse and add Cards, and ask the Assistant, on sample data in your browser.";
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: "/demo" },
    // So a shared /demo link gets a title and text, not just the picture (src/app/opengraph-image.tsx).
    openGraph: { type: "website", url: "/demo", siteName: "KhuenJai", title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** The demo's Home: the same Board and route map as the app, on the sample Decks. */
export default async function DemoHomePage() {
  const signs = await getHomeSigns();
  return (
    <AppShell current="home" {...demoShell} dock={<DemoHomeDock studyDeck={signs.studyDeck} />}>
      <DemoHome signs={signs} />
    </AppShell>
  );
}
