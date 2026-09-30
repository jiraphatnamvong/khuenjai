import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export const locales = ["th", "en"] as const;
export type Locale = (typeof locales)[number];

/**
 * The UI language, with no language in the URL (docs/stack.md). It comes from
 * the kj-lang cookie, which the language switch and the User's saved setting
 * both write. Thai is the default. Adding a language = one messages file.
 */
export const LOCALE_COOKIE = "kj-lang";

const isLocale = (value: unknown): value is Locale => locales.includes(value as Locale);

export default getRequestConfig(async ({ locale: requested }) => {
  // An explicit locale (e.g. the second language of a stacked sign) wins over the cookie.
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(requested) ? requested : isLocale(fromCookie) ? fromCookie : "th";
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    timeZone: "Asia/Bangkok",
  };
});
