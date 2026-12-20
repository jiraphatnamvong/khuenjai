import type { Locale } from "./request";

const isLocale = (value: unknown): value is Locale => value === "th" || value === "en";

/**
 * Thai or English from a browser's Accept-Language header: Thai only when the
 * browser ranks Thai above English (by q, then by order). A browser that lists
 * neither, or sends no header (most crawlers), gets English: someone whose
 * browser doesn't ask for Thai is more likely to read English.
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  const best: Record<Locale, { q: number; at: number }> = { th: { q: 0, at: Infinity }, en: { q: 0, at: Infinity } };
  (header ?? "").split(",").forEach((part, at) => {
    const [tag = "", ...params] = part.trim().toLowerCase().split(";");
    const base = tag.trim().split("-")[0];
    if (!isLocale(base)) return;
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const q = qParam === undefined ? 1 : Number(qParam.slice(2));
    if (!Number.isFinite(q) || q <= 0) return;
    if (q > best[base].q) best[base] = { q, at };
  });
  const { th, en } = best;
  return th.q > en.q || (th.q > 0 && th.q === en.q && th.at < en.at) ? "th" : "en";
}

/**
 * The UI language for a request, first match wins:
 * 1. an explicit locale (the second language of a stacked sign),
 * 2. the kj-lang cookie (the language switch),
 * 3. a signed-in User's saved setting (Thai unless they switched), so the app
 *    looks as it always has for Users,
 * 4. for a signed-out visitor, the browser's language.
 */
export function pickLocale(input: {
  requested?: string;
  cookie?: string;
  saved?: Locale | null;
  acceptLanguage?: string | null;
}): Locale {
  if (isLocale(input.requested)) return input.requested;
  if (isLocale(input.cookie)) return input.cookie;
  if (input.saved) return input.saved;
  return localeFromAcceptLanguage(input.acceptLanguage);
}
