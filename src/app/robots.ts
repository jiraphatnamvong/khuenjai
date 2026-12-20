import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Crawlers may read every page: the app's pages say noindex themselves (the
 * root layout's default), and a page blocked here could still be indexed from
 * links, because the crawler would never see that noindex. Only /api is kept out.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
