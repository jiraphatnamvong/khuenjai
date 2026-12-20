"use client";

import Link from "next/link";
import { appPaths } from "@/lib/paths";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { copySharedDeckAction, type CopyResult } from "./actions";
import s from "./share.module.css";

/** "Add to my Decks", then where the copy went: study it now, or see it in Browse. */
export function AddCopy({ token }: { token: string }) {
  const t = useTranslations("share");
  const [result, setResult] = useState<CopyResult | null>(null);
  const [pending, startTransition] = useTransition();

  if (result?.ok) {
    return (
      <div className={s.added} role="status">
        <p className={s.addedText}>
          <Icon name="check" size={20} />
          {t("added", { deck: result.deckName, count: result.noteCount })}
        </p>
        <div className={s.actions}>
          <Link href={appPaths().study(result.deckId)} className={s.primary}>
            <Icon name="play" size={18} />
            {t("studyNow")}
          </Link>
          <Link href={result.browse} className={s.ghost}>
            {t("seeInBrowse")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={s.actions}>
      <button
        type="button"
        className={s.primary}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setResult(await copySharedDeckAction(token).catch((): CopyResult => ({ ok: false, error: "failed" })));
          })
        }
      >
        <Icon name="plus" size={18} />
        {pending ? t("adding") : t("add")}
      </button>
      {result && !result.ok && (
        <p className={s.error} role="alert">
          {t(`errors.${result.error}`)}
        </p>
      )}
    </div>
  );
}
