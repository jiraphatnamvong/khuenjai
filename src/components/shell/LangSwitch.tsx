"use client";

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useTransition } from "react";
import { setLanguageAction } from "@/app/actions/language";
import { useAppEnv } from "@/components/AppEnv";
import type { Locale } from "@/i18n/request";
import s from "./AppShell.module.css";

/** ไทย / EN: a segmented pair, the chosen one filled ink (DESIGN.md "Language switch"). */
export function LangSwitch({ label, className }: { label: string; className?: string }) {
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { demo } = useAppEnv();
  const choose = (next: Locale) => {
    if (next === locale || pending) return;
    startTransition(async () => {
      // The demo only sets the cookie (LOCALE_COOKIE in src/i18n/request.ts): a signed-in visitor's saved language stays as it is.
      if (demo) document.cookie = `kj-lang=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      else await setLanguageAction(next);
      router.refresh();
    });
  };
  return (
    <div className={[s.lang, className].filter(Boolean).join(" ")} role="group" aria-label={label} aria-busy={pending || undefined}>
      <button type="button" lang="th" aria-pressed={locale === "th"} onClick={() => choose("th")}>
        ไทย
      </button>
      <button type="button" lang="en" aria-pressed={locale === "en"} onClick={() => choose("en")}>
        EN
      </button>
    </div>
  );
}
