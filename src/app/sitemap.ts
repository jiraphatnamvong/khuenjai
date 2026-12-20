import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** The two pages that may be indexed: the homepage and the demo. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/demo`, changeFrequency: "monthly", priority: 0.8 },
  ];
}
