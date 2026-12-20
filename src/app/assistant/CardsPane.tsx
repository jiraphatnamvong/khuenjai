"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { CardDoor } from "@/components/card/CardDoor";
import { Icon } from "@/components/Icon";
import { DECK_NAME_SEPARATOR, NOTE_TYPE_FIELDS, renderCard, type FieldName } from "@/lib/core";
import type { ChangeKind, TurnView } from "@/lib/data/assistant";
import type { NoteCard } from "@/lib/data/notes";
import { deckLine } from "@/lib/deck-lines";
import { NOTE_KINDS, paneCardCount, paneGroups } from "./turn-notes";
import s from "./assistant.module.css";

/** One Card preview: the door showing the question; Flip shows the answer under it. */
function CardTile({
  card,
  kinds,
  askedToDelete,
  from,
}: {
  card: NoteCard;
  kinds: ChangeKind[];
  askedToDelete: boolean;
  from: string;
}) {
  const t = useTranslations("assistant");
  const tn = useTranslations("note");
  const { paths } = useAppEnv();
  const [flipped, setFlipped] = useState(false);
  const rendered = renderCard(card.noteType, card.fields, 0);
  const labels = Object.fromEntries(
    (["front", "back", ...NOTE_TYPE_FIELDS.vocabulary] as FieldName[])
      .filter((f) => f !== "add_production")
      .map((f) => [f, tn(`fields.${f}`)])
  ) as Partial<Record<FieldName, string>>;
  return (
    <li className={s.tile} data-ask={askedToDelete ? "" : undefined}>
      <div className={s.tileMarks}>
        {kinds.map((k) => (
          <span key={k} className={s.tileMark} data-kind={k}>
            {t(`mark.${k}`)}
          </span>
        ))}
        {askedToDelete && (
          <span className={s.tileMark} data-kind="ask">
            <Icon name="trash" size={14} />
            {t("mark.ask")}
          </span>
        )}
      </div>
      <CardDoor
        compact
        line={deckLine(card.deckName)}
        station={card.deckName.split(DECK_NAME_SEPARATOR).at(-1) ?? ""}
        noteTypeLabel={tn(`noteTypes.${card.noteType}`)}
        question={rendered.question}
        answer={flipped ? rendered.answer : null}
        labels={labels}
      />
      <div className={s.tileActions}>
        <button type="button" className={s.textButton} aria-pressed={flipped} onClick={() => setFlipped((f) => !f)}>
          <Icon name="flip" size={16} />
          {flipped ? t("showFront") : t("showBack")}
        </button>
        <Link className={s.textButton} href={paths.note(card.id, from)}>
          <Icon name="edit" size={16} />
          {t("editCard")}
        </Link>
      </div>
    </li>
  );
}

/**
 * The right half of the Assistant (DESIGN.md "Cards pane"): every Note this
 * Chat made, changed or deleted, as Card previews grouped by request, oldest
 * first like the Chat, each Note once. Undone or deleted ones stay as a struck
 * label so the record is whole.
 */
export function CardsPane({
  turns,
  cards,
  focusTurn,
  from,
  working,
}: {
  turns: TurnView[];
  cards: Map<string, NoteCard>;
  /** The request whose "See cards" was pressed: scrolled into view and marked. */
  focusTurn: { id: string; at: number } | null;
  from: string;
  /** The Assistant is working: new Cards may appear. */
  working: boolean;
}) {
  const t = useTranslations("assistant");
  const groups = paneGroups(turns);
  const total = paneCardCount(groups, cards);
  const scroller = useRef<HTMLDivElement>(null);
  const scrollTo = (turnId: string) =>
    scroller.current?.querySelector(`[data-turn="${turnId}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  useEffect(() => {
    if (focusTurn) scrollTo(focusTurn.id);
  }, [focusTurn]);

  // While the Assistant works, follow its request as its group appears at the bottom
  // (only on a new group: starting to work must not jump to the previous request).
  const newest = groups.at(-1)?.turn.id;
  const follow = useEffectEvent((turnId: string) => {
    if (working) scrollTo(turnId);
  });
  useEffect(() => {
    if (newest) follow(newest);
  }, [newest]);

  return (
    <section className={s.pane} aria-labelledby="cards-h">
      <header className={s.paneHead}>
        <h2 id="cards-h" className={s.paneTitle}>
          {t("cardsTitle")}
        </h2>
        {working && <span className={s.paneWorking}>{t("cardsLive")}</span>}
        <span className={`${s.paneCount} num`} aria-label={t("cardsCount", { count: total })}>
          {total}
        </span>
      </header>
      <div className={s.paneBody} ref={scroller}>
        {groups.length === 0 ? (
          <div className={s.paneEmpty}>
            <div className={s.paneEmptyDoors} aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <p>{t("cardsEmpty")}</p>
          </div>
        ) : (
          groups.map(({ turn, index, ids }) => {
            const kindsOf = (id: string) =>
              turn.changes
                .filter((g) => NOTE_KINDS.has(g.kind) && g.items.some((i) => i.targetId === id && !i.undone))
                .map((g) => g.kind);
            // A mark every Card of the request shares ("New" on all 10) says nothing: leave it out.
            const shown = ids.filter((id) => cards.has(id));
            const shared = shown.length > 1 ? kindsOf(shown[0]).filter((k) => shown.every((id) => kindsOf(id).includes(k))) : [];
            const asked = (id: string) =>
              turn.suggestions.some((x) => x.kind === "delete_note" && x.targetId === id && x.status === "pending");
            const labelOf = (id: string) =>
              turn.changes.flatMap((g) => g.items).find((i) => i.targetId === id)?.label ??
              turn.suggestions.find((x) => x.targetId === id)?.label ??
              "";
            return (
              <section
                key={turn.id}
                className={s.group}
                data-turn={turn.id}
                data-focus={focusTurn?.id === turn.id ? focusTurn.at : undefined}
                aria-label={t("request", { n: index + 1 })}
              >
                <h3 className={s.groupHead}>
                  <span className={s.groupNum}>{t("request", { n: index + 1 })}</span>
                  <span className={s.groupText}>{turn.source ? turn.source.name : turn.userText}</span>
                  {turn.undoneAt && <span className={s.groupUndone}>{t("undone")}</span>}
                </h3>
                <ul className={s.tiles}>
                  {ids.map((id) => {
                    const card = cards.get(id);
                    if (!card) {
                      return (
                        <li key={id} className={s.tileGone}>
                          <span>{labelOf(id)}</span>
                          <small>{turn.undoneAt ? t("undone") : t("gone")}</small>
                        </li>
                      );
                    }
                    return (
                      <CardTile
                        key={id}
                        card={card}
                        kinds={kindsOf(id).filter((k) => !shared.includes(k))}
                        askedToDelete={asked(id)}
                        from={from}
                      />
                    );
                  })}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </section>
  );
}
