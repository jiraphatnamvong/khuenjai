"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import type { SkipReason, SuggestionView, TurnView } from "@/lib/data/assistant";
import { NOTE_KINDS } from "./turn-notes";
import s from "./assistant.module.css";

/**
 * What one request changed, as one quiet line under the reply (DESIGN.md
 * "Changes line"): "✓ 6 Notes added · 1 Deck created", See cards, Undo, and
 * the full list folded under it. Deletes wait below as Suggestions.
 */
export function ChangesLine({
  turn,
  from,
  busy,
  onUndo,
  onShowCards,
}: {
  turn: TurnView;
  from: string;
  busy: boolean;
  onUndo: (turnId: string) => void;
  onShowCards: (turnId: string) => void;
}) {
  const t = useTranslations("assistant");
  const { paths } = useAppEnv();
  const [open, setOpen] = useState(false);
  if (turn.changes.length === 0) return null;
  const undone = turn.undoneAt !== null;
  const hasCards = turn.changes.some((g) => NOTE_KINDS.has(g.kind));

  return (
    <div className={s.changes} data-undone={undone ? "" : undefined}>
      <div className={s.changesLine}>
        <button type="button" className={s.changesSummary} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Icon name={undone ? "undo" : "check"} size={16} className={s.changesMark} />
          {undone && <span className={s.undoneLabel}>{t("undone")} · </span>}
          {turn.changes.map((g, i) => (
            <span key={g.kind}>
              {i > 0 && " · "}
              {t(`kinds.${g.kind}`, { count: g.items.length })}
            </span>
          ))}
          <Icon name="chev" size={16} className={s.changesChev} />
        </button>
        <span className={s.changesActions}>
          {hasCards && !undone && (
            <button type="button" className={s.textButton} onClick={() => onShowCards(turn.id)}>
              {t("seeCards")}
              <Icon name="arrow" size={16} />
            </button>
          )}
          {turn.canUndo && (
            <button type="button" className={s.textButton} disabled={busy} onClick={() => onUndo(turn.id)}>
              <Icon name="undo" size={16} />
              {busy ? t("undoing") : t("undo")}
            </button>
          )}
        </span>
      </div>
      {open && (
        <ul className={s.changesList}>
          {turn.changes.map((g) => (
            <li key={g.kind}>
              <span className={s.changesKind}>{t(`kinds.${g.kind}`, { count: g.items.length })}</span>
              <span className={s.changesItems}>
                {g.items.map((item, i) => (
                  <span key={`${item.targetId}-${i}`} data-undone={item.undone ? "" : undefined}>
                    {i > 0 && " · "}
                    {NOTE_KINDS.has(g.kind) && !item.undone ? (
                      <Link href={paths.note(item.targetId, from)}>{item.label}</Link>
                    ) : (
                      item.label
                    )}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {undone && turn.undoSkipped.length > 0 && <Skipped skipped={turn.undoSkipped} />}
    </div>
  );
}

/** A delete the Assistant asks about: what and why, then Keep or Delete; afterwards, what was decided. */
export function SuggestionRow({
  suggestion,
  busy,
  onDecide,
}: {
  suggestion: SuggestionView;
  busy: boolean;
  onDecide: (id: string, accept: boolean) => void;
}) {
  const t = useTranslations("assistant");
  const pending = suggestion.status === "pending";
  return (
    <div className={s.ask} data-status={suggestion.status}>
      <Icon name="trash" size={18} className={s.askMark} />
      <div className={s.askText}>
        <span className={s.askTitle}>
          {t(`suggestion.${suggestion.kind}`)}: <span className={s.askTarget}>{suggestion.label}</span>?
        </span>
        {suggestion.reason && <span className={s.askReason}>{suggestion.reason}</span>}
      </div>
      {pending ? (
        <div className={s.askButtons}>
          <button type="button" className={s.keep} disabled={busy} onClick={() => onDecide(suggestion.id, false)}>
            {t("keep")}
          </button>
          <button type="button" className={s.delete} disabled={busy} onClick={() => onDecide(suggestion.id, true)}>
            {t("delete")}
          </button>
        </div>
      ) : (
        <span className={s.askOutcome}>
          {suggestion.status === "accepted" ? t("deleted") : suggestion.status === "rejected" ? t("kept") : t("outOfDate")}
        </span>
      )}
    </div>
  );
}

function Skipped({ skipped }: { skipped: { label: string; reason: SkipReason }[] }) {
  const t = useTranslations("assistant");
  return (
    <div className={s.skipped}>
      <p>{t("skipped", { count: skipped.length })}</p>
      <ul>
        {skipped.map((item, i) => (
          <li key={`${item.label}-${i}`}>
            {item.label}: {t(`skipReasons.${item.reason}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
