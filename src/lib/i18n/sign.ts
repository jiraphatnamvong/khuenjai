import { getLocale, getTranslations } from "next-intl/server";
import { locales, type Locale } from "@/i18n/request";

/**
 * For stacked signs (DESIGN.md "Stacked Sign"): the same message in the
 * chosen language and in the other one, which is shown small underneath.
 */
export async function getSignTranslations(namespace: string) {
  const locale = (await getLocale()) as Locale;
  const other = locales.find((l) => l !== locale) ?? locale;
  const [primary, secondary] = await Promise.all([
    getTranslations({ locale, namespace }),
    getTranslations({ locale: other, namespace }),
  ]);
  type Values = Parameters<typeof primary>[1];
  return (key: string, values?: Values) => ({
    primary: primary(key, values),
    secondary: secondary(key, values),
    otherLocale: other,
  });
}
