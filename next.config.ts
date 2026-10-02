import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Images may come only from here and from Supabase Storage (signed URLs): a Note
// field can never load a picture from elsewhere, which would leak that it was
// opened (ADR 0006). Only img-src is set, so scripts, fonts and dev tools are untouched.
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";

const nextConfig: NextConfig = {
  experimental: {
    // A shrunk picture is at most 2 MB (MAX_MEDIA_BYTES), plus room for the form encoding.
    serverActions: { bodySizeLimit: "3mb" },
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
