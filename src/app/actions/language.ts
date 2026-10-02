"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { LOCALE_COOKIE, locales, type Locale } from "@/i18n/request";

/** Switches the menu language: the kj-lang cookie, and the User's saved setting when signed in. */
export async function setLanguageAction(locale: Locale): Promise<void> {
  if (!locales.includes(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const user = await getCurrentUser();
  if (user && user.uiLanguage !== locale) {
    await getDb().update(users).set({ uiLanguage: locale }).where(eq(users.id, user.id));
  }
}
