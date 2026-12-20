import { useLocale, useTranslations } from "next-intl";
import { LedNumber } from "@/components/LedNumber";
import { LineBadge } from "@/components/LineBadge";
import { Sign } from "@/components/Sign";
import { fillSign } from "@/lib/i18n/fill-sign";
import { appPaths } from "@/lib/paths";
import { StudyButton } from "./StudyButton";
import type { HomeDeck, HomeSigns } from "./types";
import s from "./home.module.css";

/** About 10 seconds a Card, Anki's rough average, rounded to whole minutes. */
const minutesFor = (cards: number) => Math.max(1, Math.round((cards * 10) / 60));

/**
 * The platform board (DESIGN.md signature): one dark panel, the day's single
 * number drawn in amber dot-matrix, the New/Due split and the time it takes,
 * then the departures, each Deck with Cards left, and the Study button.
 * Renders on the server (Home) and in the browser (the demo): signs come in as props.
 */
export function Board({
  decks,
  timeZone,
  signs,
  base = "",
}: {
  decks: HomeDeck[];
  timeZone: string;
  signs: HomeSigns;
  /** Path prefix: "" in the app, "/demo" in the demo (src/lib/paths.ts). */
  base?: string;
}) {
  const t = useTranslations("home");
  const locale = useLocale();

  const totalNew = decks.reduce((n, d) => n + d.newCount, 0);
  const totalDue = decks.reduce((n, d) => n + d.dueCount, 0);
  const total = totalNew + totalDue;
  const departures = decks.filter((d) => d.newCount + d.dueCount > 0);
  const next = departures[0];
  const tomorrow = decks.reduce((n, d) => n + d.dueTomorrow, 0);
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  }).format(new Date());

  return (
    <section className={s.board} aria-labelledby="board-h">
      <div className={s.boardTop}>
        <h1 id="board-h" className={s.boardTitle}>
          <Sign {...signs.dueToday} />
        </h1>
        <div className={s.boardDate}>{date}</div>
      </div>
      <div className={s.ledRow}>
        <LedNumber className={s.led} value={total} label={t("cardsCount", { count: total })} />
        <div className={s.ledUnit}>
          <Sign {...signs.cards} />
        </div>
      </div>
      <div className={s.split}>
        <span>
          <i className={s.key} style={{ background: "var(--count-new)" }} />
          {t("new")} <b className="num">{totalNew}</b>
        </span>
        <span>
          <i className={s.key} style={{ background: "var(--count-due)" }} />
          {t("due")} <b className="num">{totalDue}</b>
        </span>
        {total > 0 && <span>{t("aboutMin", { min: minutesFor(total) })}</span>}
      </div>
      {next ? (
        <div className={s.boardNext}>
          <ol className={s.departures} aria-label={t("nextUp")}>
            {departures.map((d) => (
              <li key={d.id} className={s.departure}>
                <LineBadge deckName={d.fullName} />
                <span className={s.depName}>{d.name}</span>
                <span className={`${s.depCount} num`}>{d.newCount + d.dueCount}</span>
              </li>
            ))}
          </ol>
          <div className={s.boardStudy}>
            <StudyButton
              deck={{ id: next.id, fullName: next.fullName, count: next.newCount + next.dueCount }}
              href={appPaths(base).study(next.id)}
              label={fillSign(signs.studyDeck, { deck: next.name })}
            />
          </div>
        </div>
      ) : decks.length > 0 ? (
        <p className={s.boardEmpty}>
          <b>{t("allDone")}</b>
          <br />
          {t("allDoneMsg", { count: tomorrow })}
        </p>
      ) : null}
    </section>
  );
}
