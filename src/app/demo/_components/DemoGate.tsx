"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/Skeleton";
import { resetDemo, type DemoQuery } from "@/demo/store";
import s from "./demo.module.css";

/** A demo read that found nothing to show (a Deck or Note not in the sample data). */
export const MISSING = Symbol("missing");

/**
 * Shows a demo screen once its data is read: the page's skeleton while the
 * database starts (a second or two on the first page), a way out if it
 * can't, and the screen itself after that.
 */
export function DemoGate<T>({
  query,
  skeleton,
  children,
}: {
  query: DemoQuery<T | typeof MISSING>;
  skeleton: React.ComponentProps<typeof Skeleton>["kind"];
  children: (data: T) => React.ReactNode;
}) {
  const t = useTranslations("demo");
  if (query.status === "loading") {
    return (
      <>
        <p className="visually-hidden" role="status">
          {t("loading")}
        </p>
        <Skeleton kind={skeleton} />
      </>
    );
  }
  if (query.status === "error") {
    return (
      <div className={s.state} role="alert">
        <p>{t("failed")}</p>
        <button type="button" onClick={resetDemo}>
          {t("retry")}
        </button>
      </div>
    );
  }
  if (query.data === MISSING) {
    return (
      <div className={s.state}>
        <p>{t("missing")}</p>
        <Link href="/demo">{t("backHome")}</Link>
      </div>
    );
  }
  return children(query.data);
}
