import type { Metadata, Viewport } from "next";
import { Anuphan } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const anuphan = Anuphan({
  variable: "--font-anuphan",
  subsets: ["thai", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  // Resolves relative canonical and Open Graph URLs (src/lib/site.ts).
  metadataBase: new URL(SITE_URL),
  title: "ขึ้นใจ KhuenJai",
  description: "Spaced-repetition flashcards with an Assistant that writes the cards.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef1f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1013" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={anuphan.variable}>
      <body>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
