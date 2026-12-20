"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import type { SkipReason, SuggestionView, TurnView } from "@/lib/data/assistant";
import { newDeckPaths, opensNote } from "./turn-notes";
import s from "./assistant.module.css";

/**
 * What one request changed, as one quiet line under the reply (DESIGN.md
 * "Changes line"): "✓ 6 Notes added · 1 Deck created", See cards, Undo, and
 * the full list folded under it. Deletes are changes like the rest; a delete
 * the User must OK first waits below in Suggestions.
 */
export function ChangesLine({
  turn,
  from,
  busy,
  onUndo,
  onShowCards,
  hasCards,
  noteExists,
}: {
  turn: TurnView;
  from: string;
  busy: boolean;
  onUndo: (turnId: string) => void;
  onShowCards: (turnId: string) => void;
  /** The request has a group in the Cards pane (a newer request may have claimed all its Notes). */
  hasCards: boolean;
  /** Whether a Note still exists, so its name can link to the editor. */
  noteExists: (id: string) => boolean;
}) {
  const t = useTranslations("assistant");
  const { paths } = useAppEnv();
  const [open, setOpen] = useState(false);
  if (turn.changes.length === 0) return null;
  const undone = turn.undoneAt !== null;
  const summary = (g: TurnView["changes"][number]) => {
    const paths = g.kind === "create_deck" ? newDeckPaths(g.items.map((i) => i.label)) : [];
    // "Created Test::Animals, Test::Spare" says more than "Created 3 Decks" (the 3rd being "Test").
    return paths.length > 0 && paths.length <= 2
      ? t("kinds.create_deck_named", { name: paths.join(", ") })
      : t(`kinds.${g.kind}`, { count: g.items.length });
  };

  return (
    <div className={s.changes} data-undone={undone ? "" : undefined}>
      <div className={s.changesLine}>
        <button type="button" className={s.changesSummary} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Icon name={undone ? "undo" : "check"} size={16} className={s.changesMark} />
          {undone && <span className={s.undoneLabel}>{t("undone")} · </span>}
          {turn.changes.map((g, i) => (
            <span key={g.kind}>
              {i > 0 && " · "}
              {summary(g)}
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
                    {opensNote(g.kind, item.undone) && noteExists(item.targetId) ? (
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

/**
 * The deletes of one request that wait for the User's OK (a whole Deck, or a
 * Chat that has had a Source, Notes past 200): each with Keep or Delete, and with two or
 * more pending, Keep all and Delete all, so nobody clicks through a list.
 */
export function Suggestions({
  turn,
  busy,
  onDecide,
  onDecideAll,
}: {
  turn: TurnView;
  busy: boolean;
  onDecide: (id: string, accept: boolean) => void;
  onDecideAll: (accept: boolean) => void;
}) {
  const t = useTranslations("assistant");
  const { suggestions } = turn;
  if (suggestions.length === 0) return null;
  // Accepted, and its delete undone since (not skipped): what was deleted is back.
  const restored = (x: SuggestionView) =>
    x.status === "accepted" && turn.changes.some((g) => g.items.some((i) => i.targetId === x.targetId && i.undone));
  const pending = suggestions.filter((x) => x.status === "pending").length;
  return (
    <div className={s.asks}>
      {pending > 1 && (
        <div className={s.asksHead}>
          <span>{t("waiting", { count: pending })}</span>
          <div className={s.askButtons}>
            <button type="button" className={s.keep} disabled={busy} onClick={() => onDecideAll(false)}>
              {t("keepAll")}
            </button>
            <button type="button" className={s.delete} disabled={busy} onClick={() => onDecideAll(true)}>
              {t("deleteAll", { count: pending })}
            </button>
          </div>
        </div>
      )}
      {suggestions.map((suggestion) => (
        <SuggestionRow key={suggestion.id} suggestion={suggestion} restored={restored(suggestion)} busy={busy} onDecide={onDecide} />
      ))}
    </div>
  );
}

/** A delete the Assistant asks about: what and why, then Keep or Delete; afterwards, what was decided. */
function SuggestionRow({
  suggestion,
  restored,
  busy,
  onDecide,
}: {
  suggestion: SuggestionView;
  restored: boolean;
  busy: boolean;
  onDecide: (id: string, accept: boolean) => void;
}) {
  const t = useTranslations("assistant");
  const pending = suggestion.status === "pending";
  return (
    <div className={s.ask} data-status={restored ? "undone" : suggestion.status}>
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
          {restored ? t("deletedUndone") : suggestion.status === "accepted" ? t("deleted") : suggestion.status === "rejected" ? t("kept") : t("outOfDate")}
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
