"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import { LineBadge } from "@/components/LineBadge";
import { deckLine } from "@/lib/deck-lines";
import type { HomeDeck, HomeStation } from "./types";
import s from "./home.module.css";

/** New and Due in Anki's colours; zero in ink-3. Done or Empty instead when nothing is left. */
function Counts({ item }: { item: HomeStation }) {
  const t = useTranslations("home");
  if (item.cardTotal === 0) return <span className={s.doneMark}>{t("empty")}</span>;
  if (item.newCount + item.dueCount === 0) {
    return (
      <span className={s.doneMark}>
        <Icon name="check" size={16} />
        {t("done")}
      </span>
    );
  }
  return (
    <span className={s.counts}>
      <span className={item.newCount ? s.countNew : s.zero} title={t("new")}>
        {item.newCount}
      </span>
      <span className={item.dueCount ? s.countDue : s.zero} title={t("due")}>
        {item.dueCount}
      </span>
    </span>
  );
}

function GoButton({ item, small }: { item: HomeStation; small?: boolean }) {
  const t = useTranslations("home");
  const { paths } = useAppEnv();
  const open = item.newCount + item.dueCount > 0;
  const label = t("studyDeck", { deck: item.fullName });
  return open ? (
    <Link href={paths.study(item.id)} className={s.go} data-small={small ? "" : undefined} aria-label={label}>
      <Icon name="play" size={18} />
    </Link>
  ) : (
    <span className={s.go} data-small={small ? "" : undefined} aria-disabled="true">
      <Icon name="play" size={18} />
    </span>
  );
}

/**
 * The route map (DESIGN.md): one line per Deck leaving its badge; unfolded,
 * it runs down through each Subdeck as a station. Done stations are struck
 * through with a filled stop.
 */
export function RouteMap({ decks, initialOpen }: { decks: HomeDeck[]; initialOpen: string | null }) {
  const t = useTranslations("home");
  const [open, setOpen] = useState<Set<string>>(() => new Set(initialOpen ? [initialOpen] : []));
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ul className={s.routes}>
      {decks.map((deck) => {
        const isOpen = open.has(deck.id) && deck.stations.length > 0;
        const done = deck.cardTotal > 0 && deck.newCount + deck.dueCount === 0;
        return (
          <li
            key={deck.id}
            className={s.route}
            data-open={isOpen ? "" : undefined}
            data-done={done ? "" : undefined}
            style={{ "--line": `var(${deckLine(deck.fullName)})` } as React.CSSProperties}
          >
            <div className={s.routeHead}>
              {deck.stations.length > 0 ? (
                <button
                  type="button"
                  className={s.routeToggle}
                  aria-expanded={isOpen}
                  aria-controls={`st-${deck.id}`}
                  aria-label={t("showSubdecks", { deck: deck.name })}
                  onClick={() => toggle(deck.id)}
                >
                  <LineBadge deckName={deck.fullName} />
                  <span className={s.routeName}>{deck.name}</span>
                  <Counts item={deck} />
                  <Icon name="chev" size={20} className={s.chev} />
                </button>
              ) : (
                <div className={s.routeToggle}>
                  <LineBadge deckName={deck.fullName} />
                  <span className={s.routeName}>{deck.name}</span>
                  <Counts item={deck} />
                </div>
              )}
              <GoButton item={deck} />
            </div>
            {deck.stations.length > 0 && (
              <div className={s.stationsWrap} id={`st-${deck.id}`} inert={!isOpen}>
                <div>
                  <ol className={s.stations} aria-label={deck.name}>
                    {deck.stations.map((st) => {
                      const stDone = st.cardTotal > 0 && st.newCount + st.dueCount === 0;
                      return (
                        <li key={st.id} className={s.station} data-done={stDone ? "" : undefined}>
                          <i className={s.stop} aria-hidden="true" />
                          <span className={s.stationName}>
                            {st.name}
                            <small>{st.fullName}</small>
                          </span>
                          <Counts item={st} />
                          <GoButton item={st} small />
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
