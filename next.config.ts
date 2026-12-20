import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Images may come only from here and from Supabase Storage (signed URLs): a Note
// field can never load a picture from elsewhere, which would leak that it was
// opened (ADR 0006). Only img-src is set, so scripts, fonts and dev tools are untouched.
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";

const nextConfig: NextConfig = {
  // Every href, router.push and redirect target is checked against the real routes at build time (docs/routing-plan.md).
  typedRoutes: true,
  experimental: {
    // A shrunk picture is at most 2 MB (MAX_MEDIA_BYTES), plus room for the form encoding.
    serverActions: { bodySizeLimit: "3mb" },
  },
  // Old addresses from before the routing change (docs/routing-plan.md, section 5).
  // Checked before the proxy and the pages. Permanent only where the move is.
  async redirects() {
    return [
      { source: "/study/:deckId", destination: "/decks/:deckId/study", permanent: true },
      { source: "/demo/study/:deckId", destination: "/demo/decks/:deckId/study", permanent: true },
      // Share Links signed in through here; now the sign-in page takes ?next= itself.
      // Temporary, so the address can be dropped later.
      { source: "/share/:token/sign-in", destination: "/sign-in?next=/share/:token", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [{ key: "Content-Security-Policy", value: `img-src 'self' data: blob: ${supabaseOrigin}`.trim() }],
      },
    ];
  },
};

// Reads src/i18n/request.ts.
export default createNextIntlPlugin()(nextConfig);
