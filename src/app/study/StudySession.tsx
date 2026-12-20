"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { CardDoor } from "@/components/card/CardDoor";
import { Icon } from "@/components/Icon";
import { LedNumber } from "@/components/LedNumber";
import { LineBadge } from "@/components/LineBadge";
import { Sign } from "@/components/Sign";
import { CardState, DECK_NAME_SEPARATOR, Rating, renderCard, type FieldName, type NoteType } from "@/lib/core";
import { deckLine } from "@/lib/deck-lines";
import type { StudyCard } from "@/lib/data/study";
import { StudyButton } from "@/app/decks/StudyButton";
import type { ArriveInfo, EditableNote, QueueResult } from "./actions";
import { EditPanel } from "./EditPanel";
import s from "./study.module.css";

type SignLabel = { primary: string; secondary: string; otherLocale: string };
export type StudySigns = Record<
  "showAnswer" | "again" | "hard" | "good" | "easy" | "arrived" | "studied" | "studyNext",
  SignLabel
>;

const RATING_KEYS = ["again", "hard", "good", "easy"] as const;
const DEPART_MS = 190;
const REDUCED_DEPART_MS = 120;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Anki-style interval labels: 10m, 3h, 4d, 1.5mo, 1.2y. */
function useInterval() {
  const t = useTranslations("study.ivl");
  return (ms: number) => {
    if (ms < HOUR) return t("minutes", { n: Math.max(1, Math.round(ms / MINUTE)) });
    if (ms < DAY) return t("hours", { n: Math.round(ms / HOUR) });
    const days = ms / DAY;
    if (days < 31) return t("days", { n: Math.round(days) });
    if (days < 365) return t("months", { n: (days / 30).toFixed(1) });
    return t("years", { n: (days / 365).toFixed(1) });
  };
}

const lastPart = (fullName: string) => fullName.split(DECK_NAME_SEPARATOR).at(-1) ?? fullName;

/**
 * A Study Session (DESIGN.md): the ride progress across the top, the Card
 * as a platform-screen door, Show answer, then Again / Hard / Good / Easy
 * with each one's next interval. Keys: Space or Enter shows the answer,
 * Space rates Good, 1–4 rate, E edits the Note, Esc ends.
 *
 * Ratings are saved in order in the background, so the next Card shows at
 * once; each save returns the Deck's queue as it is now, which brings back
 * Cards rated Again when they come Due, as in Anki.
 */
export function StudySession({
  deck,
  deckNames,
  initialQueue,
  signs,
}: {
  deck: { id: string; fullName: string };
  deckNames: Record<string, string>;
  initialQueue: StudyCard[];
  signs: StudySigns;
}) {
  const t = useTranslations("study");
  const tn = useTranslations("note");
  const router = useRouter();
  // After signing in again, come back to this Study Session.
  const pathname = usePathname();
  const { study, paths } = useAppEnv();
  const formatInterval = useInterval();

  const [queue, setQueue] = useState(initialQueue);
  const [revealed, setRevealed] = useState(false);
  const [departing, setDeparting] = useState<StudyCard | null>(null);
  const [arriving, setArriving] = useState(false);
  const [pressed, setPressed] = useState<Rating | null>(null);
  const [progress, setProgress] = useState({ passed: 0, total: initialQueue.length, again: 0, studied: 0 });
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<"signed-out" | "failed" | "cannot-undo" | null>(null);
  const [arrive, setArrive] = useState<{ info: ArriveInfo; minutes: number } | null>(null);
  const [startedAt] = useState(() => Date.now());

  const studied = useRef(new Set<string>());
  const shownAt = useRef(0);
  const pending = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  // The Ratings of this Study Session, newest last, for Undo (Z). logId arrives once the Rating is saved.
  const history = useRef<{ card: StudyCard; rating: Rating; logId: string | null }[]>([]);
  const [undoable, setUndoable] = useState(0);
  // The Note being edited in the panel (E), if any.
  const [editing, setEditing] = useState<string | null>(null);

  const current = queue[0];
  const shown = departing ?? current;
  const done = !current && !departing && !syncing;

  // A new Card on screen: the answer hides and its thinking time starts.
  useEffect(() => {
    shownAt.current = Date.now();
  }, [current?.id]);

  // The end of the line: what falls Due tomorrow and where to go next.
  useEffect(() => {
    if (!done) return;
    let live = true;
    study.arrive(deck.id).then(
      (info) =>
        live &&
        setArrive({
          info: info ?? { dueTomorrow: 0, next: null },
          minutes: Math.max(1, Math.round((Date.now() - startedAt) / MINUTE)),
        })
    );
    return () => {
      live = false;
    };
  }, [done, deck.id, startedAt, study]);

  /** The server's queue, keeping the Card on screen where it is if it's still in it. */
  const reconcile = useCallback((fresh: StudyCard[]) => {
    setQueue((local) => {
      const head = local[0];
      const same = head && fresh.find((c) => c.id === head.id);
      if (same) return [same, ...fresh.filter((c) => c.id !== head.id)];
      setRevealed(false);
      return fresh;
    });
  }, []);

  const settle = useCallback(
    async (result: QueueResult) => {
      if (result.ok) {
        if (pending.current === 0) reconcile(result.queue);
        return;
      }
      if (result.error === "signed-out") {
        setError("signed-out");
        return;
      }
      // The Rating wasn't saved: reload the queue, which shows that Card again.
      setError("failed");
      const again = await study.queue(deck.id).catch(() => null);
      if (again?.ok && pending.current === 0) reconcile(again.queue);
    },
    [deck.id, reconcile, study]
  );

  const reveal = useCallback(() => {
    if (!current || revealed || departing) return;
    setRevealed(true);
  }, [current, revealed, departing]);

  const rate = useCallback(
    (rating: Rating) => {
      if (!current || !revealed || departing || editing || error === "signed-out") return;
      const card = current;
      const durationMs = Math.max(0, Date.now() - shownAt.current);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const entry = { card, rating, logId: null as string | null };
      history.current.push(entry);
      setUndoable(history.current.length);
      setPressed(rating);
      setDeparting(card);
      setQueue((q) => q.filter((c) => c.id !== card.id));
      setRevealed(false);
      setError(null);
      studied.current.add(card.id);
      setProgress((p) => ({
        passed: p.passed + 1,
        total: p.total + (rating === Rating.Again ? 1 : 0),
        again: p.again + (rating === Rating.Again ? 1 : 0),
        studied: studied.current.size,
      }));
      setTimeout(
        () => {
          setDeparting(null);
          setPressed(null);
          setArriving(true);
        },
        reduce ? REDUCED_DEPART_MS : DEPART_MS
      );

      pending.current += 1;
      setSyncing(true);
      chain.current = chain.current.then(async () => {
        const result = await study.review({ deckId: deck.id, cardId: card.id, rating, durationMs }).catch(
          (): QueueResult => ({ ok: false, error: "failed" })
        );
        pending.current -= 1;
        if (result.ok && "reviewLogId" in result) entry.logId = result.reviewLogId;
        else {
          // Not saved, so nothing to undo: the Card comes back with the reloaded queue.
          history.current = history.current.filter((h) => h !== entry);
          setUndoable(history.current.length);
        }
        await settle(result);
        if (pending.current === 0) setSyncing(false);
      });
    },
    [current, revealed, departing, editing, error, deck.id, settle, study]
  );

  /**
   * Undo (Anki's Ctrl+Z): the last rated Card comes back on screen at once,
   * question side up, and the server restores its schedule exactly.
   */
  const undo = useCallback(() => {
    const entry = history.current.at(-1);
    if (!entry || departing || editing || error === "signed-out") return;
    history.current = history.current.slice(0, -1);
    setUndoable(history.current.length);
    setError(null);
    setRevealed(false);
    setQueue((q) => [entry.card, ...q.filter((c) => c.id !== entry.card.id)]);
    if (!history.current.some((h) => h.card.id === entry.card.id)) studied.current.delete(entry.card.id);
    const wasAgain = entry.rating === Rating.Again;
    setProgress((p) => ({
      passed: Math.max(0, p.passed - 1),
      total: p.total - (wasAgain ? 1 : 0),
      again: p.again - (wasAgain ? 1 : 0),
      studied: studied.current.size,
    }));

    pending.current += 1;
    setSyncing(true);
    chain.current = chain.current.then(async () => {
      const result = entry.logId
        ? await study.undoReview({ deckId: deck.id, reviewLogId: entry.logId }).catch(
            (): QueueResult => ({ ok: false, error: "failed" })
          )
        : await study.queue(deck.id).catch((): QueueResult => ({ ok: false, error: "failed" }));
      pending.current -= 1;
      if (!result.ok && result.error === "cannot-undo") {
        setError("cannot-undo");
        const again = await study.queue(deck.id).catch(() => null);
        if (again?.ok && pending.current === 0) reconcile(again.queue);
      } else {
        await settle(result as QueueResult);
      }
      if (pending.current === 0) setSyncing(false);
    });
  }, [departing, editing, error, deck.id, reconcile, settle, study]);

  /**
   * A saved edit redraws every queued Card of that Note (its Siblings too) at
   * once, then refreshes the queue: the edit can change other Notes' Cards
   * too, as a word's Senses list each other.
   */
  const applyEdit = useCallback(
    (note: EditableNote) => {
      const redraw = <C extends StudyCard>(c: C): C => {
        if (c.noteId !== note.id) return c;
        try {
          return { ...c, ...renderCard(note.noteType, note.fields, c.ord, c.otherSenses) };
        } catch {
          return c; // That Card no longer exists for the Note; the next queue refresh drops it.
        }
      };
      setQueue((q) => q.map(redraw));
      history.current = history.current.map((h) => ({ ...h, card: redraw(h.card) }));
      study.queue(deck.id)
        .then((result) => {
          if (result.ok && pending.current === 0) reconcile(result.queue);
        })
        .catch(() => {});
    },
    [deck.id, reconcile, study]
  );

  const editHref = shown ? paths.note(shown.noteId, paths.study(deck.id)) : paths.home();

  // The keyboard grammar of the Study Session.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      // While the edit panel is open, keys belong to it; Esc closes it wherever the focus is.
      if (editing) {
        if (e.key === "Escape") setEditing(null);
        return;
      }
      // Undo: Z, or Ctrl/Cmd+Z as in Anki. Works on the end-of-line screen too.
      if ((e.key === "z" || e.key === "Z") && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        router.push(paths.home());
        return;
      }
      if (!current) return;
      if (e.key === " " || e.key === "Enter") {
        // Enter on a focused button is that button's own click.
        if (e.key === "Enter" && target?.closest("button, a")) return;
        e.preventDefault();
        if (!revealed) reveal();
        else if (e.key === " ") rate(Rating.Good);
      } else if (/^[1-4]$/.test(e.key) && revealed) {
        e.preventDefault();
        rate(Number(e.key) as Rating);
      } else if (e.key === "e" || e.key === "E") {
        e.preventDefault();
        if (shown) setEditing(shown.noteId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, revealed, reveal, rate, router, undo, editing, shown, paths]);

  const line = deckLine(deck.fullName);
  const parts = deck.fullName.split(DECK_NAME_SEPARATOR);

  if (done) {
    return (
      <Arrive
        deck={deck}
        studied={progress.studied}
        minutes={arrive?.minutes ?? null}
        again={progress.again}
        info={arrive?.info ?? null}
        signs={signs}
        onUndo={undoable > 0 ? undo : null}
      />
    );
  }

  // New / Learning / Due of what's left, the current Card's kind underlined (Anki's counts).
  const newLeft = queue.filter((c) => c.state === CardState.New).length;
  const learnLeft = queue.filter((c) => c.state === CardState.Learning || c.state === CardState.Relearning).length;
  const dueLeft = queue.filter((c) => c.state === CardState.Review).length;
  const kind = !current
    ? null
    : current.state === CardState.New
      ? "n"
      : current.state === CardState.Review
        ? "d"
        : "l";

  const labels = Object.fromEntries(
    (["example", "collocations", "mnemonic"] as FieldName[]).map((f) => [f, tn(`fields.${f}`)])
  ) as Partial<Record<FieldName, string>>;
  const noteTypeLabel = (type: NoteType, ord: number) =>
    type === "vocabulary"
      ? tn(`cardNames.vocabulary${ord}`)
      : type === "basic_reversed" && ord === 1
        ? tn("cardNames.basic1")
        : tn(`noteTypes.${type}`);

  const total = Math.max(progress.total, progress.passed + queue.length);
  const pct = total ? progress.passed / total : 0;

  return (
    <div
      className={s.study}
      data-editing={editing ? "" : undefined}
      style={{ "--line": `var(${line})` } as React.CSSProperties}
    >
      <header className={s.bar}>
        <Link href={paths.home()} className={s.end}>
          <Icon name="close" size={20} />
          <span>{t("end")}</span>
        </Link>
        <div className={s.where}>
          <LineBadge deckName={deck.fullName} small />
          <span className={s.path}>
            {parts[0]}
            {parts.length > 1 && <span> › {parts.slice(1).join(" › ")}</span>}
          </span>
        </div>
        {undoable > 0 && (
          <button
            type="button"
            className={s.undo}
            onClick={undo}
            disabled={!!departing}
            aria-label={t("undoTitle")}
            title={t("undoTitle")}
          >
            <Icon name="undo" size={18} />
            <span className={s.undoLabel}>{t("undo")}</span>
            <kbd>Z</kbd>
          </button>
        )}
        <span
          className={s.counts}
          aria-label={`${t("new")} ${newLeft}, ${t("learning")} ${learnLeft}, ${t("due")} ${dueLeft}`}
        >
          <span className={newLeft ? s.n : s.zero} data-cur={kind === "n" ? "" : undefined} title={t("new")}>
            {newLeft}
          </span>
          <span className={learnLeft ? s.l : s.zero} data-cur={kind === "l" ? "" : undefined} title={t("learning")}>
            {learnLeft}
          </span>
          <span className={dueLeft ? s.d : s.zero} data-cur={kind === "d" ? "" : undefined} title={t("due")}>
            {dueLeft}
          </span>
        </span>
      </header>

      <div className={s.ride} aria-hidden="true">
        <div className={s.track}>
          <div className={s.fill} style={{ transform: `scaleX(${pct})` }} />
          {total <= 40 && (
            <div className={s.stops}>
              {Array.from({ length: total }, (_, i) => (
                <i key={i} data-passed={i < progress.passed ? "" : undefined} />
              ))}
            </div>
          )}
          <div className={s.pos} style={{ transform: `translateX(${pct * 100}%)` }}>
            <div className={s.train} />
          </div>
        </div>
        <div className={s.meta}>
          <span>{t("cardOf", { n: Math.min(progress.passed + 1, total), total })}</span>
          <span>{t("left", { count: queue.length })}</span>
        </div>
      </div>

      {error && (
        <p className={s.error} role="alert">
          {error === "signed-out" ? (
            <>
              {t("signedOut")} <Link href={paths.signIn(pathname)}>{t("signIn")}</Link>
            </>
          ) : (
            t(error === "cannot-undo" ? "cannotUndo" : "failed")
          )}
        </p>
      )}

      <main className={s.stage}>
        {shown ? (
          <CardDoor
            key={shown.id}
            line={deckLine(deckNames[shown.deckId] ?? deck.fullName)}
            station={lastPart(deckNames[shown.deckId] ?? deck.fullName)}
            noteTypeLabel={noteTypeLabel(shown.noteType, shown.ord)}
            leechLabel={shown.isLeech ? "leech" : undefined}
            question={shown.question}
            answer={departing || revealed ? shown.answer : null}
            labels={labels}
            anim={departing ? "depart" : arriving ? "arrive" : undefined}
            onAnimationEnd={() => setArriving(false)}
            action={
              <button type="button" className={s.edit} onClick={() => setEditing(shown.noteId)} disabled={!!editing}>
                <Icon name="edit" size={18} />
                <span>{t("edit")}</span>
                <kbd>E</kbd>
              </button>
            }
          />
        ) : (
          <div className={s.waiting} aria-live="polite">
            <span className={s.waitLine} />
          </div>
        )}
      </main>

      <footer className={s.answer}>
        <div className={s.answerInner}>
          {!revealed && !departing ? (
            <button type="button" className={s.reveal} onClick={reveal} disabled={!current}>
              <Sign {...signs.showAnswer} />
              <kbd>Space</kbd>
            </button>
          ) : (
            <div className={s.ratings} role="group" aria-label={t("rating")}>
              {RATING_KEYS.map((key, i) => {
                const rating = (i + 1) as Rating;
                const preview = shown?.previews.find((p) => p.rating === rating);
                return (
                  <button
                    key={key}
                    type="button"
                    className={s.rate}
                    data-r={rating}
                    data-pressed={pressed === rating ? "" : undefined}
                    onClick={() => rate(rating)}
                    disabled={!!editing}
                    autoFocus={rating === Rating.Good}
                  >
                    <span className={`${s.ivl} num`}>{preview ? formatInterval(preview.intervalMs) : ""}</span>
                    <Sign {...signs[key]} />
                    <kbd>{rating}</kbd>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </footer>

      {editing && (
        <EditPanel
          key={editing}
          noteId={editing}
          fullEditorHref={editHref}
          onClose={() => setEditing(null)}
          onSaved={applyEdit}
        />
      )}
    </div>
  );
}

/** The end of the line: what was studied, then the next Deck or back Home. */
function Arrive({
  deck,
  studied,
  minutes,
  again,
  info,
  signs,
  onUndo,
}: {
  deck: { id: string; fullName: string };
  studied: number;
  minutes: number | null;
  again: number;
  info: ArriveInfo | null;
  signs: StudySigns;
  /** Brings the last rated Card back, when there is one. */
  onUndo: (() => void) | null;
}) {
  const t = useTranslations("study");
  const { paths } = useAppEnv();
  return (
    <main className={s.arrive} style={{ "--line": `var(${deckLine(deck.fullName)})` } as React.CSSProperties}>
      <section className={s.arrivePanel} aria-labelledby="arrive-h">
        <div className={s.terminus}>
          <LineBadge deckName={deck.fullName} />
          <span className={s.terminusLine} aria-hidden="true" />
        </div>
        <h1 id="arrive-h" className={s.arriveTitle}>
          <Sign {...signs.arrived} />
        </h1>
        <p className={s.arriveDeck}>{deck.fullName}</p>
        {studied > 0 ? (
          <>
            <div className={s.ledRow}>
              <LedNumber className={s.led} value={studied} label={`${studied} ${signs.studied.primary}`} />
              <div className={s.ledUnit}>
                <Sign {...signs.studied} />
              </div>
            </div>
            <dl className={s.stats}>
              <div>
                <dt>{t("time")}</dt>
                <dd>{minutes === null ? "…" : t("minutes", { count: minutes })}</dd>
              </div>
              <div>
                <dt>{t("againCount")}</dt>
                <dd className="num" data-again={again ? "" : undefined}>
                  {again}
                </dd>
              </div>
              <div>
                <dt>{t("nextDue")}</dt>
                <dd className={s.small}>{info ? t("tomorrowN", { count: info.dueTomorrow }) : "…"}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className={s.nothing}>{t("nothingDue")}</p>
        )}
        <div className={s.arriveActions}>
          {info?.next && (
            <StudyButton
              inDeckColour
              deck={{ id: info.next.id, fullName: info.next.fullName, count: info.next.count }}
              href={paths.study(info.next.id)}
              label={{
                ...signs.studyNext,
                primary: signs.studyNext.primary.replace("{deck}", info.next.name),
                secondary: signs.studyNext.secondary.replace("{deck}", info.next.name),
              }}
            />
          )}
          <Link href={paths.home()} className={s.plain}>
            {t("backHome")}
          </Link>
          {onUndo && (
            <button type="button" className={s.arriveUndo} onClick={onUndo}>
              <Icon name="undo" size={18} />
              {t("undoLast")}
              <kbd>Z</kbd>
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
