"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { BROWSE_PAGE_SIZE, LEECH_TAG, MAX_BULK_NOTES, formatTerm, hasTerm, parseBrowseSearch, toggleTerm, type BrowseSort } from "@/lib/core";
import type { BrowseDeck, BrowseRow, BrowseTag } from "@/lib/data/browse";
import { deckLine } from "@/lib/deck-lines";
import { deleteNotesAction, moveNotesAction, suspendNotesAction, tagNotesAction, type BrowseError } from "./actions";
import { DeckPanel, type Notice } from "./DeckPanel";
import s from "./browse.module.css";

const SORTS: BrowseSort[] = ["added", "word", "due"];
const FILTERS = [
  { key: "new", term: "is:new" },
  { key: "due", term: "is:due" },
  { key: "suspended", term: "is:suspended" },
  { key: "leech", term: formatTerm("tag", LEECH_TAG) },
] as const;

function browseHref({ q, sort, n }: { q: string; sort: BrowseSort; n?: number }) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q);
  if (sort !== "added") params.set("sort", sort);
  if (n && n > BROWSE_PAGE_SIZE) params.set("n", String(n));
  const query = params.toString();
  return query ? `/browse?${query}` : "/browse";
}

/** What the search is exactly, so the sidebar can mark it: one Deck, one Tag, or nothing (All Notes). */
function currentPick(q: string) {
  const terms = parseBrowseSearch(q);
  const only = terms.length === 1 && !terms[0].negate ? terms[0] : null;
  return {
    all: terms.length === 0,
    deck: only?.kind === "deck" ? only.value.toLocaleLowerCase() : null,
    tag: only?.kind === "tag" ? only.value.toLocaleLowerCase() : null,
  };
}

type Panel = "move" | "tags" | "delete" | null;
type Result = { ok: true } | { ok: false; error: BrowseError };

function Status({ row }: { row: BrowseRow }) {
  const t = useTranslations("browse");
  const { status } = row;
  return (
    <span className={s.status} data-kind={status.kind}>
      {status.kind === "suspended" && <Icon name="pause" size={14} />}
      {status.kind === "later" ? t("status.later", { days: status.days }) : t(`status.${status.kind}`)}
    </span>
  );
}

/**
 * Browse (Operate): search in Anki's syntax, one row per Note, the Decks and
 * Tags beside it. Ticking Notes raises the selection board with Move, Tags,
 * Suspend and Delete. A row opens the Edit Note screen, which comes back here.
 */
export function BrowseView({
  heading,
  q,
  sort,
  n,
  total,
  rows,
  decks,
  tags,
}: {
  heading: React.ReactNode;
  q: string;
  sort: BrowseSort;
  n: number;
  total: number;
  rows: BrowseRow[];
  decks: BrowseDeck[];
  tags: BrowseTag[];
}) {
  const t = useTranslations("browse");
  const router = useRouter();
  const id = useId();
  const [draft, setDraft] = useState(q);
  const [shownQ, setShownQ] = useState(q);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [value, setValue] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [sideOpen, setSideOpen] = useState(false);
  const [navigating, startNav] = useTransition();
  const [acting, startAct] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The URL changed without typing (Back, a sidebar pick): show its search in the box.
  if (q !== shownQ) {
    setShownQ(q);
    if (q.trim() !== draft.trim()) setDraft(q);
  }

  const chosen = rows.filter((r) => selected.has(r.id));
  const allChosen = rows.length > 0 && chosen.length === rows.length;
  const allSuspended = chosen.length > 0 && chosen.every((r) => r.status.kind === "suspended");
  const pick = currentPick(q);
  const here = browseHref({ q, sort, n });

  const go = (next: { q?: string; sort?: BrowseSort; n?: number }) => {
    clearTimeout(timer.current);
    const nextQ = next.q ?? q;
    if (next.q !== undefined || next.sort !== undefined) {
      setSelected(new Set());
      setPanel(null);
    }
    startNav(() => router.replace(browseHref({ q: nextQ, sort: next.sort ?? sort, n: next.n }), { scroll: false }));
  };

  const pickFromSide = (query: string) => {
    setDraft(query);
    setSideOpen(false);
    go({ q: query });
  };

  // A done notice clears itself; errors stay until the next action.
  useEffect(() => {
    if (notice?.kind !== "done") return;
    const id = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(id);
  }, [notice]);

  // "/" jumps to the search, Esc clears the selection (when not typing elsewhere).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        search.current?.focus();
      } else if (e.key === "Escape" && !typing) {
        setPanel(null);
        setSelected(new Set());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleRow = (index: number, shift: boolean) => {
    const row = rows[index];
    const on = !selected.has(row.id);
    const next = new Set(selected);
    // Shift-click ticks or unticks the whole range since the last one, as in a file list.
    const [from, to] = shift && anchor !== null ? [Math.min(anchor, index), Math.max(anchor, index)] : [index, index];
    for (const r of rows.slice(from, to + 1)) {
      if (on) next.add(r.id);
      else next.delete(r.id);
    }
    setSelected(next);
    setAnchor(index);
  };

  const act = (run: () => Promise<Result & Record<string, unknown>>, done: (r: Record<string, unknown>) => string) =>
    startAct(async () => {
      const result = await run().catch((): Result => ({ ok: false, error: "failed" }));
      if (!result.ok) return setNotice({ kind: "error", text: t(`errors.${result.error}`) });
      setNotice({ kind: "done", text: done(result) });
      setSelected(new Set());
      setPanel(null);
      setValue("");
    });

  const ids = chosen.map((r) => r.id);
  const count = chosen.length;
  const openPanel = (next: Panel) => {
    setPanel((p) => (p === next ? null : next));
    setValue("");
  };

  return (
    <div className={s.page}>
      <h1 className={s.title}>{heading}</h1>

      <div className={s.layout}>
        <div className={s.sideWrap} data-open={sideOpen ? "" : undefined}>
          <button
            type="button"
            className={s.sideToggle}
            aria-expanded={sideOpen}
            aria-controls={`${id}-side`}
            onClick={() => setSideOpen((o) => !o)}
          >
            <span className={s.sideToggleLabel}>
              {t("decksAndTags")}
              <small>{pick.all ? t("allNotes") : q}</small>
            </span>
            <Icon name="chev" size={20} className={s.chev} />
          </button>
          <div id={`${id}-side`} className={s.sideBody}>
            <DeckPanel decks={decks} tags={tags} q={pick} onPick={pickFromSide} onNotice={setNotice} />
          </div>
        </div>

        <section className={s.results} aria-labelledby={`${id}-count`}>
          <form
            className={s.searchRow}
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              go({ q: draft });
            }}
          >
            <label className={s.search}>
              <Icon name="search" size={20} className={s.searchIcon} />
              <span className="visually-hidden">{t("searchLabel")}</span>
              <input
                ref={search}
                type="search"
                value={draft}
                placeholder={t("searchPlaceholder")}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                maxLength={500}
                onChange={(e) => {
                  const next = e.target.value;
                  setDraft(next);
                  clearTimeout(timer.current);
                  timer.current = setTimeout(() => go({ q: next }), 300);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && draft) {
                    e.stopPropagation();
                    setDraft("");
                    go({ q: "" });
                  }
                }}
              />
              {navigating ? (
                <span className={s.searching} aria-hidden="true" />
              ) : draft ? (
                <button
                  type="button"
                  className={s.clear}
                  aria-label={t("clearSearch")}
                  onClick={() => {
                    setDraft("");
                    go({ q: "" });
                    search.current?.focus();
                  }}
                >
                  <Icon name="close" size={18} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </label>
          </form>

          <div className={s.filters} role="group" aria-label={t("filtersLabel")}>
            {FILTERS.map((f) => {
              const on = hasTerm(q, f.term);
              return (
                <button
                  key={f.key}
                  type="button"
                  className={s.filter}
                  data-kind={f.key}
                  aria-pressed={on}
                  onClick={() => {
                    const next = toggleTerm(q, f.term);
                    setDraft(next);
                    go({ q: next });
                  }}
                >
                  {on && <Icon name="check" size={16} />}
                  {t(`filter.${f.key}`)}
                </button>
              );
            })}
          </div>

          {notice && (
            <p className={s.notice} data-kind={notice.kind} role={notice.kind === "error" ? "alert" : "status"}>
              <Icon name={notice.kind === "done" ? "check" : "notice"} size={18} />
              {notice.text}
            </p>
          )}

          {total === 0 && pick.all ? (
            <div className={s.empty}>
              <h2 className={s.emptyTitle}>{t("emptyTitle")}</h2>
              <p>{t("emptyMsg")}</p>
              <div className={s.emptyActions}>
                <Link href="/notes/new" className={s.primary}>
                  <Icon name="plus" size={18} />
                  {t("addNote")}
                </Link>
                <Link href="/assistant" className={s.ghost}>
                  <Icon name="assistant" size={18} />
                  {t("openAssistant")}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className={s.listHead}>
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={allChosen}
                    disabled={rows.length === 0}
                    ref={(el) => {
                      if (el) el.indeterminate = chosen.length > 0 && !allChosen;
                    }}
                    onChange={() => setSelected(allChosen ? new Set() : new Set(rows.map((r) => r.id)))}
                  />
                  <span className={s.box} aria-hidden="true">
                    <Icon name="check" size={16} />
                  </span>
                  <span className="visually-hidden">{t("selectAll")}</span>
                </label>
                <span id={`${id}-count`} className={s.total} aria-live="polite">
                  {rows.length < total ? t("showing", { shown: rows.length, total }) : t("noteCount", { count: total })}
                </span>
                <label className={s.sort}>
                  <span>{t("sort")}</span>
                  <select value={sort} onChange={(e) => go({ sort: e.target.value as BrowseSort })}>
                    {SORTS.map((key) => (
                      <option key={key} value={key}>
                        {t(`sortBy.${key}`)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {rows.length === 0 ? (
                <div className={s.noMatch}>
                  <p>{t("noMatch", { q })}</p>
                  <button
                    type="button"
                    className={s.ghost}
                    onClick={() => {
                      setDraft("");
                      go({ q: "" });
                    }}
                  >
                    {t("clearSearch")}
                  </button>
                </div>
              ) : (
                <ul className={s.rows} data-busy={navigating ? "" : undefined}>
                  {rows.map((row, index) => {
                    const on = selected.has(row.id);
                    const word = row.word || "—";
                    return (
                      <li
                        key={row.id}
                        className={s.row}
                        data-selected={on ? "" : undefined}
                        data-suspended={row.status.kind === "suspended" ? "" : undefined}
                        style={{ "--line": `var(${deckLine(row.deckName)})` } as React.CSSProperties}
                      >
                        <label className={s.check}>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => {}}
                            onClick={(e) => toggleRow(index, e.shiftKey)}
                          />
                          <span className={s.box} aria-hidden="true">
                            <Icon name="check" size={16} />
                          </span>
                          <span className="visually-hidden">{t("selectNote", { word })}</span>
                        </label>
                        <Link
                          href={`/notes/${row.id}?from=${encodeURIComponent(here)}`}
                          className={s.rowLink}
                          aria-label={t("edit", { word })}
                        >
                          <span className={s.word}>{word}</span>
                          <span className={s.meaning}>{row.meaning}</span>
                          <span className={s.meta}>
                            <i className={s.dot} aria-hidden="true" />
                            <span className={s.deck}>{row.deckName}</span>
                            {row.tags
                              .filter((tag) => tag.toLocaleLowerCase() !== LEECH_TAG)
                              .map((tag) => (
                                <span key={tag} className={s.tag}>
                                  #{tag}
                                </span>
                              ))}
                            {row.isLeech && <span className={s.leech}>{t("leech")}</span>}
                          </span>
                          <Status row={row} />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}

              {rows.length < total && n < MAX_BULK_NOTES && (
                <button
                  type="button"
                  className={s.more}
                  disabled={navigating}
                  onClick={() => go({ n: n + BROWSE_PAGE_SIZE })}
                >
                  {t("showMore", { count: Math.min(BROWSE_PAGE_SIZE, total - rows.length) })}
                </button>
              )}
            </>
          )}

          {count > 0 && (
            <div
              className={s.board}
              role="region"
              aria-label={`${count} ${t("selected")}`}
              onKeyDown={(e) => {
                // Esc closes the open panel first, then clears the selection.
                if (e.key !== "Escape") return;
                e.stopPropagation();
                if (panel) setPanel(null);
                else setSelected(new Set());
              }}
            >
              {panel === "move" && (
                <form
                  className={s.boardPanel}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const deckName = value.trim();
                    act(
                      () => moveNotesAction({ noteIds: ids, deckName }),
                      (r) => t("done.moved", { count: Number(r.moved), deck: String(r.deckName) })
                    );
                  }}
                >
                  <label className={s.boardLabel} htmlFor={`${id}-move`}>
                    {t("moveLabel", { count })}
                  </label>
                  <div className={s.boardInputRow}>
                    <input
                      id={`${id}-move`}
                      className={s.boardInput}
                      list={`${id}-decks`}
                      value={value}
                      autoFocus
                      autoComplete="off"
                      maxLength={500}
                      placeholder={t("newDeckPlaceholder")}
                      aria-describedby={`${id}-move-help`}
                      onChange={(e) => setValue(e.target.value)}
                    />
                    <datalist id={`${id}-decks`}>
                      {decks.map((d) => (
                        <option key={d.id} value={d.fullName} />
                      ))}
                    </datalist>
                    <button type="submit" className={s.boardGo} disabled={acting || value.trim() === ""}>
                      {t("move")}
                    </button>
                  </div>
                  <span id={`${id}-move-help`} className={s.boardHelp}>
                    {t("moveHelp")}
                  </span>
                </form>
              )}

              {panel === "tags" && (
                <form
                  className={s.boardPanel}
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(
                      () => tagNotesAction({ noteIds: ids, add: [value], remove: [] }),
                      (r) => t("done.tagged", { count: Number(r.changed) })
                    );
                  }}
                >
                  <label className={s.boardLabel} htmlFor={`${id}-tag`}>
                    {t("tagLabel", { count })}
                  </label>
                  <div className={s.boardInputRow}>
                    <input
                      id={`${id}-tag`}
                      className={s.boardInput}
                      list={`${id}-tags`}
                      value={value}
                      autoFocus
                      autoComplete="off"
                      maxLength={100}
                      placeholder={t("tagPlaceholder")}
                      onChange={(e) => setValue(e.target.value)}
                    />
                    <datalist id={`${id}-tags`}>
                      {tags.map((tag) => (
                        <option key={tag.id} value={tag.name} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      className={s.boardPlain}
                      disabled={acting || value.trim() === ""}
                      onClick={() =>
                        act(
                          () => tagNotesAction({ noteIds: ids, add: [], remove: [value] }),
                          (r) => t("done.tagged", { count: Number(r.changed) })
                        )
                      }
                    >
                      {t("removeTag")}
                    </button>
                    <button type="submit" className={s.boardGo} disabled={acting || value.trim() === ""}>
                      {t("addTag")}
                    </button>
                  </div>
                </form>
              )}

              {panel === "delete" && (
                <div className={s.boardPanel} role="group" aria-label={t("delete")}>
                  <p className={s.boardLabel}>{t("deleteNotesConfirm", { count })}</p>
                  <div className={s.boardInputRow}>
                    <button type="button" className={s.boardPlain} onClick={() => setPanel(null)}>
                      {t("cancel")}
                    </button>
                    <button
                      type="button"
                      className={s.boardDanger}
                      disabled={acting}
                      autoFocus
                      onClick={() =>
                        act(
                          () => deleteNotesAction({ noteIds: ids }),
                          (r) => t("done.deleted", { count: Number(r.deleted) })
                        )
                      }
                    >
                      <Icon name="trash" size={18} />
                      {t("delete")}
                    </button>
                  </div>
                </div>
              )}

              <div className={s.boardRow}>
                <span className={s.boardCount}>
                  <b className="num">{count}</b>
                  {t("selected")}
                </span>
                <div className={s.boardActions}>
                  <button
                    type="button"
                    className={s.boardButton}
                    aria-pressed={panel === "move"}
                    onClick={() => openPanel("move")}
                  >
                    <Icon name="move" size={20} />
                    {t("move")}
                  </button>
                  <button
                    type="button"
                    className={s.boardButton}
                    aria-pressed={panel === "tags"}
                    onClick={() => openPanel("tags")}
                  >
                    <Icon name="tag" size={20} />
                    {t("tags")}
                  </button>
                  <button
                    type="button"
                    className={s.boardButton}
                    disabled={acting}
                    onClick={() =>
                      act(
                        () => suspendNotesAction({ noteIds: ids, suspended: !allSuspended }),
                        (r) => t(allSuspended ? "done.unsuspended" : "done.suspended", { count: Number(r.changed) })
                      )
                    }
                  >
                    <Icon name={allSuspended ? "play" : "pause"} size={20} />
                    {allSuspended ? t("unsuspend") : t("suspend")}
                  </button>
                  <button
                    type="button"
                    className={s.boardButton}
                    data-danger=""
                    aria-pressed={panel === "delete"}
                    onClick={() => openPanel("delete")}
                  >
                    <Icon name="trash" size={20} />
                    {t("delete")}
                  </button>
                </div>
                <button
                  type="button"
                  className={s.boardClose}
                  aria-label={t("clearSelection")}
                  onClick={() => {
                    setSelected(new Set());
                    setPanel(null);
                  }}
                >
                  <Icon name="close" size={20} />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
