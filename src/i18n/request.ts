import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth/session";
import { pickLocale } from "./pick-locale";

export const locales = ["th", "en"] as const;
export type Locale = (typeof locales)[number];

/**
 * The UI language, with no language in the URL (docs/stack.md). It comes from
 * the kj-lang cookie, which the language switch and the User's saved setting
 * both write; without it, a signed-in User gets their saved setting (Thai by
 * default) and a signed-out visitor their browser's language (pick-locale.ts).
 * Adding a language = one messages file.
 */
export const LOCALE_COOKIE = "kj-lang";

export default getRequestConfig(async ({ locale: requested }) => {
  const cookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = pickLocale({
    requested,
    cookie,
    // Only looked up when nothing above decides (no cookie yet). getCurrentUser
    // is cached per request, so a page that also needs the User pays once.
    saved: requested || cookie ? null : ((await getCurrentUser())?.uiLanguage ?? null),
    acceptLanguage: (await headers()).get("accept-language"),
  });
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    timeZone: "Asia/Bangkok",
  };
});
