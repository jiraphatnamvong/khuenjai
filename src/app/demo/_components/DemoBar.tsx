"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { resetDemo } from "@/demo/store";
import s from "./demo.module.css";

/** The line above every demo screen: what this is, Start over, and the way back to the homepage. */
export function DemoBar() {
  const t = useTranslations("demo");
  const router = useRouter();
  return (
    <div className={s.bar} role="note">
      <span className={s.label}>{t("label")}</span>
      <span className={s.notice}>{t("notice")}</span>
      <button
        type="button"
        className={s.action}
        onClick={() => {
          resetDemo();
          router.push("/demo");
        }}
      >
        {t("reset")}
      </button>
      <Link href="/?home" className={s.action}>
        {t("about")}
      </Link>
    </div>
  );
}
