import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { homeJsonLd, serializeJsonLd } from "@/lib/seo/json-ld";
import { Landing, landingMetadata } from "./landing/Landing";

/**
 * The public homepage, the one page search engines may index. A signed-in
 * person is sent on to /decks by the proxy before this renders, unless the
 * address is /?home ("About KhuenJai").
 */
export async function generateMetadata(): Promise<Metadata> {
  return landingMetadata();
}

export default async function HomePage() {
  const t = await getTranslations("landing");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(homeJsonLd(t("metaDescription"))) }} />
      <Landing />
    </>
  );
}
