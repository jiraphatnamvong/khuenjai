"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import type { ChangeGroup, SkipReason, SuggestionView, TurnView } from "@/lib/data/assistant";
import s from "./assistant.module.css";

/** Changes to Notes can be opened in the Note editor; Deck and Tag changes are labels only. */
const NOTE_KINDS = new Set<ChangeGroup["kind"]>(["create_note", "edit_note", "move_note", "tag_note"]);
const PREVIEW_ITEMS = 6;

function Group({ group, from }: { group: ChangeGroup; from: string }) {
  const t = useTranslations("assistant");
  const [open, setOpen] = useState(false);
  const undone = group.items.every((i) => i.undone);
  const preview = group.items
    .slice(0, PREVIEW_ITEMS)
    .map((i) => i.label)
    .join(" · ");
  return (
    <li className={s.row} data-undone={undone ? "" : undefined}>
      <span className={s.mark} aria-hidden="true">
        <Icon name="check" size={16} />
      </span>
      <button type="button" className={s.rowMain} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={s.rowTitle}>{t(`kinds.${group.kind}`, { count: group.items.length })}</span>
        {!open && (
          <span className={s.rowPreview}>
            {preview}
            {group.items.length > PREVIEW_ITEMS && " …"}
          </span>
        )}
        <span className="visually-hidden">{open ? t("hideItems") : t("showItems")}</span>
      </button>
      <Icon name="chev" size={18} className={s.rowChev} />
      {open && (
        <ul className={s.items}>
          {group.items.map((item) => (
            <li key={item.targetId} data-undone={item.undone ? "" : undefined}>
              {NOTE_KINDS.has(group.kind) && !item.undone ? (
                <Link href={`/notes/${item.targetId}?from=${encodeURIComponent(from)}`}>{item.label}</Link>
              ) : (
                <span>{item.label}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Suggestion({
  suggestion,
  busy,
  onDecide,
}: {
  suggestion: SuggestionView;
  busy: boolean;
  onDecide: (id: string, accept: boolean) => void;
}) {
  const t = useTranslations("assistant");
  return (
    <li className={s.row} data-suggestion={suggestion.status}>
      <span className={s.mark} data-ask="" aria-hidden="true">
        <Icon name="trash" size={16} />
      </span>
      <div className={s.rowMain}>
        <span className={s.rowTitle}>
          {t(`suggestion.${suggestion.kind}`)}: <span className={s.target}>{suggestion.label}</span>
        </span>
        {suggestion.reason && <span className={s.rowPreview}>{suggestion.reason}</span>}
      </div>
      {suggestion.status === "pending" ? (
        <div className={s.decide}>
          <button type="button" className={s.keep} disabled={busy} onClick={() => onDecide(suggestion.id, false)}>
            {t("keep")}
          </button>
          <button type="button" className={s.delete} disabled={busy} onClick={() => onDecide(suggestion.id, true)}>
            <Icon name="trash" size={16} />
            {t("delete")}
          </button>
        </div>
      ) : (
        <span className={s.printed} data-status={suggestion.status}>
          {suggestion.status === "accepted" ? t("deleted") : suggestion.status === "rejected" ? t("kept") : t("outOfDate")}
        </span>
      )}
    </li>
  );
}

/**
 * The changes board (DESIGN.md, redesigned for ADR 0006): what one request
 * changed, grouped by kind and tap-to-open, the delete Suggestions waiting
 * for Keep / Delete, and one Undo for the whole request.
 */
export function ChangesBoard({
  turn,
  from,
  busy,
  onUndo,
  onDecide,
}: {
  turn: TurnView;
  from: string;
  busy: boolean;
  onUndo: (turnId: string) => void;
  onDecide: (suggestionId: string, accept: boolean) => void;
}) {
  const t = useTranslations("assistant");
  const total = turn.changes.reduce((n, g) => n + g.items.length, 0) + turn.suggestions.length;
  if (total === 0) return null;

  return (
    <section className={s.board} aria-label={t("changes")}>
      <header className={s.boardHead}>
        <span className={s.boardTitle}>{t("changes")}</span>
        <span className={s.boardCount}>
          <span className={`${s.boardNum} num`}>{total}</span>
        </span>
      </header>
      <ol className={s.rows}>
        {turn.changes.map((group) => (
          <Group key={group.kind} group={group} from={from} />
        ))}
        {turn.suggestions.map((suggestion) => (
          <Suggestion key={suggestion.id} suggestion={suggestion} busy={busy} onDecide={onDecide} />
        ))}
      </ol>
      {(turn.canUndo || turn.undoneAt) && (
        <footer className={s.boardFoot}>
          {turn.undoneAt ? (
            <>
              <p className={s.undone}>
                <Icon name="check" size={16} />
                {t("undone")}
              </p>
              {turn.undoSkipped.length > 0 && <Skipped skipped={turn.undoSkipped} />}
            </>
          ) : (
            <button type="button" className={s.undo} disabled={busy} onClick={() => onUndo(turn.id)}>
              {busy ? t("undoing") : t("undoAll")}
            </button>
          )}
        </footer>
      )}
    </section>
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
