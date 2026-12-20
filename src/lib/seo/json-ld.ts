import { SITE_URL } from "@/lib/site";

/**
 * Structured data for the homepage (schema.org, read by search engines and AI
 * crawlers): the site's name, so Google can show "KhuenJai" rather than the
 * domain, and the app itself, with who built it and where its code lives.
 */
export function homeJsonLd(description: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: "KhuenJai",
        alternateName: ["ขึ้นใจ", "Khuen Jai"],
        url: `${SITE_URL}/`,
        inLanguage: ["en", "th"],
      },
      {
        "@type": "WebApplication",
        "@id": `${SITE_URL}/#app`,
        name: "KhuenJai",
        alternateName: "ขึ้นใจ",
        url: `${SITE_URL}/`,
        description,
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web browser",
        inLanguage: ["en", "th"],
        isAccessibleForFree: true,
        screenshot: `${SITE_URL}/landing/assistant.png`,
        sameAs: ["https://github.com/jiraphatnamvong/khuenjai"],
        author: { "@type": "Person", name: "Jiraphat Namvong", url: "https://github.com/jiraphatnamvong" },
      },
    ],
  };
}

/** JSON for a <script type="application/ld+json">, with `<` escaped so text can't close the tag. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
