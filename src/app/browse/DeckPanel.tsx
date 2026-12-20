"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import { LineBadge } from "@/components/LineBadge";
import { OptionsMenu } from "@/components/OptionsMenu";
import { DECK_NAME_SEPARATOR, formatTerm } from "@/lib/core";
import type { BrowseDeck, BrowseTag } from "@/lib/data/browse";
import { deckLine } from "@/lib/deck-lines";
import type { BrowseError } from "./actions";
import { Dialog } from "./Dialog";
import s from "./browse.module.css";

export type Notice = { kind: "done" | "error"; text: string };
type Result = { ok: true } | { ok: false; error: BrowseError };

const failed = (): { ok: false; error: BrowseError } => ({ ok: false, error: "failed" });
const lower = (text: string) => text.toLocaleLowerCase();
const parentPath = (fullName: string) => fullName.split(DECK_NAME_SEPARATOR).slice(0, -1).join(DECK_NAME_SEPARATOR);
const inside = (fullName: string, of: string) =>
  lower(fullName) === lower(of) || lower(fullName).startsWith(lower(of) + DECK_NAME_SEPARATOR);

type Editing =
  | { kind: "deck"; id: string; mode: "rename" | "move" | "options" | "share" | "delete" }
  | { kind: "tag"; id: string; mode: "rename" | "delete" }
  | null;

/**
 * The Browse sidebar: the Decks as lines (badge, then Subdecks as stops) and
 * the Tags. Picking one searches for it, as Anki's sidebar does. Each has a
 * ⋯ menu; Rename, Move and Delete open inline under the row. Options, the one
 * form with several settings, opens in a dialog.
 */
export function DeckPanel({
  decks,
  tags,
  q,
  onPick,
  onNotice,
}: {
  decks: BrowseDeck[];
  tags: BrowseTag[];
  /** The current search, to mark the Deck or Tag it is exactly. */
  q: { deck: string | null; tag: string | null; all: boolean };
  onPick: (query: string) => void;
  onNotice: (notice: Notice) => void;
}) {
  const t = useTranslations("browse");
  const id = useId();
  const { browse, features } = useAppEnv();
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
  // The Options editor's Reviews per day and Production (draft holds New per day),
  // and whether it is asking to confirm what Production does to the Notes already there.
  const [draft2, setDraft2] = useState("");
  const [draftProduction, setDraftProduction] = useState(true);
  const [confirmingProduction, setConfirmingProduction] = useState(false);
  // A link just turned on or off shows at once, before the refreshed list arrives.
  const [tokens, setTokens] = useState<Record<string, string | null>>({});
  const [copied, setCopied] = useState(false);
  const tokenOf = (deck: BrowseDeck) => (deck.id in tokens ? tokens[deck.id] : deck.shareToken);
  const linkFor = (token: string) => `${window.location.origin}/share/${token}`;
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<{ at: string; error: BrowseError } | null>(null);
  const [pending, startTransition] = useTransition();

  const open = (next: Editing, value = "") => {
    setEditing(next);
    setDraft(value);
    setError(null);
    setCreating(false);
    setConfirmingProduction(false);
  };

  /** Runs a change; on success closes the editor and reports it, else shows the error at that row. */
  const change = (at: string, run: () => Promise<Result>, done: () => string, after?: () => void) =>
    startTransition(async () => {
      const result = await run().catch(failed);
      if (!result.ok) return setError({ at, error: result.error });
      setEditing(null);
      setCreating(false);
      setError(null);
      onNotice({ kind: "done", text: done() });
      after?.();
    });

  const errorAt = (at: string) =>
    error?.at === at ? (
      <p className={s.inlineError} role="alert">
        {t(`errors.${error.error}`)}
      </p>
    ) : null;

  const cancel = (
    <button type="button" className={s.ghost} onClick={() => open(null)}>
      {t("cancel")}
    </button>
  );

  return (
    <nav className={s.side} aria-label={t("decksAndTags")}>
      <div className={s.sideHead}>
        <h2 className={s.sideTitle}>{t("decks")}</h2>
        <button
          type="button"
          className={s.ghost}
          aria-expanded={creating}
          onClick={() => {
            open(null);
            setCreating((c) => !c);
          }}
        >
          <Icon name="plus" size={18} />
          {t("newDeck")}
        </button>
      </div>

      {creating && (
        <form
          className={s.inline}
          onSubmit={(e) => {
            e.preventDefault();
            const name = draft.trim();
            change(
              "new",
              () => browse.createDeck({ fullName: name }),
              () => t("done.deckCreated", { deck: name }),
              () => setDraft("")
            );
          }}
        >
          <label className={s.inlineLabel} htmlFor={`${id}-new`}>
            {t("newDeckLabel")}
          </label>
          <input
            id={`${id}-new`}
            className={s.input}
            value={draft}
            placeholder={t("newDeckPlaceholder")}
            autoComplete="off"
            autoFocus
            maxLength={500}
            aria-describedby={`${id}-new-help`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setCreating(false)}
          />
          <span id={`${id}-new-help`} className={s.caption}>
            {t("newDeckHelp")}
          </span>
          {errorAt("new")}
          <div className={s.inlineActions}>
            <button type="button" className={s.ghost} onClick={() => setCreating(false)}>
              {t("cancel")}
            </button>
            <button type="submit" className={s.primary} disabled={pending || draft.trim() === ""}>
              {t("create")}
            </button>
          </div>
        </form>
      )}

      <ul className={s.deckList}>
        <li>
          <button
            type="button"
            className={s.deckRow}
            aria-current={q.all ? "true" : undefined}
            onClick={() => onPick("")}
          >
            <span className={s.allMark} aria-hidden="true">
              <Icon name="browse" size={18} />
            </span>
            <span className={s.deckName}>{t("allNotes")}</span>
          </button>
        </li>
        {decks.length === 0 && <li className={s.sideEmpty}>{t("noDecks")}</li>}
        {decks.map((deck, i) => {
          const last = deck.depth > 0 && (decks[i + 1]?.depth ?? 0) === 0;
          const isEditing = editing?.kind === "deck" && editing.id === deck.id ? editing.mode : null;
          const subdecks = decks.filter((d) => d.id !== deck.id && inside(d.fullName, deck.fullName)).length;
          const rowKey = `deck-${deck.id}`;
          return (
            <li
              key={deck.id}
              className={s.deckItem}
              data-deck={deck.id}
              data-depth={deck.depth > 0 ? "sub" : "top"}
              data-line={deck.hasChildren && deck.depth === 0 ? "" : undefined}
              data-last={last ? "" : undefined}
              style={{ "--line": `var(${deckLine(deck.fullName)})`, "--indent": deck.depth } as React.CSSProperties}
            >
              <div className={s.deckLine}>
                <button
                  type="button"
                  className={s.deckRow}
                  aria-current={q.deck === lower(deck.fullName) ? "true" : undefined}
                  title={deck.fullName}
                  onClick={() => onPick(formatTerm("deck", deck.fullName))}
                >
                  {deck.depth === 0 ? <LineBadge deckName={deck.fullName} small /> : <i className={s.stop} aria-hidden="true" />}
                  <span className={s.deckName}>{deck.name}</span>
                  {tokenOf(deck) && (
                    <span className={s.sharedMark} title={t("sharedNow")}>
                      <Icon name="share" size={14} />
                      <span className="visually-hidden">{t("sharedNow")}</span>
                    </span>
                  )}
                  <span className={s.count}>{deck.noteCount}</span>
                </button>
                <OptionsMenu
                  label={t("options", { name: deck.fullName })}
                  items={[
                    { label: t("rename"), icon: "edit", onSelect: () => open({ kind: "deck", id: deck.id, mode: "rename" }, deck.name) },
                    {
                      label: t("move"),
                      icon: "move",
                      onSelect: () => open({ kind: "deck", id: deck.id, mode: "move" }, parentPath(deck.fullName)),
                    },
                    ...(features.sharing
                      ? [
                          {
                            label: t("share"),
                            icon: "share" as const,
                            onSelect: () => {
                              setCopied(false);
                              open({ kind: "deck", id: deck.id, mode: "share" });
                            },
                          },
                        ]
                      : []),
                    {
                      label: t("deckOptions"),
                      icon: "settings",
                      onSelect: () => {
                        open({ kind: "deck", id: deck.id, mode: "options" }, String(deck.newPerDay));
                        setDraft2(String(deck.reviewsPerDay));
                        setDraftProduction(deck.production);
                      },
                    },
                    {
                      label: t("delete"),
                      icon: "trash",
                      danger: true,
                      onSelect: () => open({ kind: "deck", id: deck.id, mode: "delete" }),
                    },
                  ]}
                />
              </div>

              {isEditing === "rename" && (
                <form
                  className={s.inline}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parent = parentPath(deck.fullName);
                    const fullName = parent ? `${parent}${DECK_NAME_SEPARATOR}${draft.trim()}` : draft.trim();
                    change(
                      rowKey,
                      () => browse.renameDeck({ deckId: deck.id, fullName }),
                      () => t("done.deckRenamed", { deck: fullName }),
                      () => q.deck === lower(deck.fullName) && onPick(formatTerm("deck", fullName))
                    );
                  }}
                >
                  <label className={s.inlineLabel} htmlFor={`${id}-${deck.id}`}>
                    {t("renameLabel", { name: deck.name })}
                  </label>
                  <input
                    id={`${id}-${deck.id}`}
                    className={s.input}
                    value={draft}
                    autoComplete="off"
                    autoFocus
                    maxLength={500}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && open(null)}
                  />
                  {errorAt(rowKey)}
                  <div className={s.inlineActions}>
                    {cancel}
                    <button type="submit" className={s.primary} disabled={pending || draft.trim() === ""}>
                      {t("save")}
                    </button>
                  </div>
                </form>
              )}

              {isEditing === "move" && (
                <form
                  className={s.inline}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fullName = draft ? `${draft}${DECK_NAME_SEPARATOR}${deck.name}` : deck.name;
                    change(
                      rowKey,
                      () => browse.renameDeck({ deckId: deck.id, fullName }),
                      () => t("done.deckRenamed", { deck: fullName }),
                      () => q.deck === lower(deck.fullName) && onPick(formatTerm("deck", fullName))
                    );
                  }}
                >
                  <label className={s.inlineLabel} htmlFor={`${id}-${deck.id}-move`}>
                    {t("moveInto", { name: deck.name })}
                  </label>
                  <select
                    id={`${id}-${deck.id}-move`}
                    className={s.input}
                    value={draft}
                    autoFocus
                    onChange={(e) => setDraft(e.target.value)}
                  >
                    <option value="">{t("topLevel")}</option>
                    {decks
                      .filter((d) => !inside(d.fullName, deck.fullName))
                      .map((d) => (
                        <option key={d.id} value={d.fullName}>
                          {d.fullName}
                        </option>
                      ))}
                  </select>
                  {errorAt(rowKey)}
                  <div className={s.inlineActions}>
                    {cancel}
                    <button type="submit" className={s.primary} disabled={pending || draft === parentPath(deck.fullName)}>
                      {t("move")}
                    </button>
                  </div>
                </form>
              )}

              {isEditing === "share" && (
                <div className={s.inline} role="group" aria-label={t("shareTitle", { name: deck.name })}>
                  <span className={s.inlineLabel}>{t("shareTitle", { name: deck.name })}</span>
                  <span className={s.caption}>{t("shareHelp")}</span>
                  {tokenOf(deck) ? (
                    <>
                      <input
                        className={`${s.input} ${s.linkInput}`}
                        readOnly
                        value={linkFor(tokenOf(deck)!)}
                        aria-label={t("shareTitle", { name: deck.name })}
                        onFocus={(e) => e.currentTarget.select()}
                      />
                      {errorAt(rowKey)}
                      <div className={s.inlineActions}>
                        <button
                          type="button"
                          className={s.textDanger}
                          disabled={pending}
                          onClick={() =>
                            startTransition(async () => {
                              const result = await browse.stopSharing({ deckId: deck.id }).catch(failed);
                              if (!result.ok) return setError({ at: rowKey, error: result.error });
                              setTokens((m) => ({ ...m, [deck.id]: null }));
                              onNotice({ kind: "done", text: t("done.shareOff", { deck: deck.fullName }) });
                            })
                          }
                        >
                          {t("stopSharing")}
                        </button>
                        {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                          <button
                            type="button"
                            className={s.ghost}
                            onClick={() =>
                              navigator.share({ text: `${deck.name}: ${linkFor(tokenOf(deck)!)}` }).catch(() => {})
                            }
                          >
                            <Icon name="share" size={16} />
                            {t("shareVia")}
                          </button>
                        )}
                        <button
                          type="button"
                          className={s.primary}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(linkFor(tokenOf(deck)!));
                              setCopied(true);
                            } catch {
                              // Clipboard can be blocked; the link stays selectable above.
                            }
                          }}
                        >
                          <Icon name={copied ? "check" : "copy"} size={16} />
                          {copied ? t("copied") : t("copyLink")}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {errorAt(rowKey)}
                      <div className={s.inlineActions}>
                        {cancel}
                        <button
                          type="button"
                          className={s.primary}
                          disabled={pending}
                          autoFocus
                          onClick={() =>
                            startTransition(async () => {
                              const result = await browse.shareDeck({ deckId: deck.id }).catch(failed);
                              if (!result.ok) return setError({ at: rowKey, error: result.error });
                              setTokens((m) => ({ ...m, [deck.id]: result.token }));
                            })
                          }
                        >
                          <Icon name="share" size={16} />
                          {t("createLink")}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {isEditing === "options" && (() => {
                // The Notes already in this Deck (not its Subdecks) whose Production Card the change adds or removes.
                const affected =
                  draftProduction === deck.production
                    ? 0
                    : draftProduction
                      ? deck.vocabularyNotes - deck.productionNotes
                      : deck.productionNotes;
                const save = () => {
                  let saved = { addedCards: 0, removedCards: 0 };
                  change(
                    rowKey,
                    async () => {
                      const result = await browse.setDeckOptions({
                        deckId: deck.id,
                        newPerDay: Number(draft),
                        reviewsPerDay: Number(draft2),
                        production: draftProduction,
                      });
                      if (result.ok) saved = result;
                      return result;
                    },
                    () =>
                      saved.removedCards > 0
                        ? t("done.optionsSavedRemoved", { deck: deck.fullName, count: saved.removedCards })
                        : saved.addedCards > 0
                          ? t("done.optionsSavedAdded", { deck: deck.fullName, count: saved.addedCards })
                          : t("done.optionsSaved", { deck: deck.fullName })
                  );
                };
                return (
                  <Dialog
                    title={t("optionsTitle", { name: deck.fullName })}
                    closeLabel={t("cancel")}
                    onClose={() => open(null)}
                    returnFocus={() => document.querySelector(`[data-deck="${deck.id}"] [aria-expanded]`)}
                  >
                    <form
                      className={s.dialogForm}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (affected > 0 && !confirmingProduction) setConfirmingProduction(true);
                        else save();
                      }}
                    >
                      <div className={s.dialogBody}>
                        <div className={s.optionsSection} role="group" aria-labelledby={`${id}-${deck.id}-limits`}>
                          <span className={s.optionsHeading} id={`${id}-${deck.id}-limits`}>
                            {t("dailyLimits")}
                          </span>
                          <label className={s.limit}>
                            <span>{t("newPerDay")}</span>
                            <input
                              className={`${s.input} ${s.limitInput} num`}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={9999}
                              step={1}
                              required
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                            />
                          </label>
                          <label className={s.limit}>
                            <span>{t("reviewsPerDay")}</span>
                            <input
                              className={`${s.input} ${s.limitInput} num`}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={9999}
                              step={1}
                              required
                              value={draft2}
                              onChange={(e) => setDraft2(e.target.value)}
                            />
                          </label>
                          <span className={s.caption}>{t("limitsHelp", { name: deck.name })}</span>
                        </div>
                        <div className={`${s.optionsSection} ${s.productionOption}`}>
                          <input
                            type="checkbox"
                            id={`${id}-${deck.id}-production`}
                            checked={draftProduction}
                            aria-describedby={`${id}-${deck.id}-production-help`}
                            onChange={(e) => {
                              setDraftProduction(e.target.checked);
                              setConfirmingProduction(false);
                            }}
                          />
                          <label htmlFor={`${id}-${deck.id}-production`}>
                            <span className={s.productionOptionLabel}>{t("productionOption")}</span>
                            <span className={s.caption} id={`${id}-${deck.id}-production-help`}>
                              {t("productionOptionHelp", { name: deck.name })}
                            </span>
                          </label>
                          {/* Only once the option is changed: what saving it does to the Notes already here. */}
                          {draftProduction !== deck.production && !confirmingProduction && (
                            <p className={s.optionNote}>{t("productionOptionScope", { name: deck.name })}</p>
                          )}
                        </div>
                        {confirmingProduction && (
                          <div className={s.optionsSection}>
                            <p className={s.confirmText} role="alert">
                              {draftProduction
                                ? t("productionAddConfirm", { name: deck.name, count: affected })
                                : t("productionRemoveConfirm", { name: deck.name, count: affected })}
                            </p>
                          </div>
                        )}
                        {errorAt(rowKey)}
                      </div>
                      <div className={s.dialogFoot}>
                        {confirmingProduction ? (
                          <>
                            <button type="button" className={s.ghost} onClick={() => setConfirmingProduction(false)}>
                              {t("back")}
                            </button>
                            <button type="submit" className={draftProduction ? s.primary : s.danger} disabled={pending} autoFocus>
                              {!draftProduction && <Icon name="trash" size={18} />}
                              {draftProduction
                                ? t("addProductionCards", { count: affected })
                                : t("removeProductionCards", { count: affected })}
                            </button>
                          </>
                        ) : (
                          <>
                            {cancel}
                            <button
                              type="submit"
                              className={s.primary}
                              disabled={
                                pending ||
                                (Number(draft) === deck.newPerDay &&
                                  Number(draft2) === deck.reviewsPerDay &&
                                  draftProduction === deck.production) ||
                                draft.trim() === "" ||
                                draft2.trim() === ""
                              }
                            >
                              {t("save")}
                            </button>
                          </>
                        )}
                      </div>
                    </form>
                  </Dialog>
                );
              })()}

              {isEditing === "delete" && (
                <div className={s.inline} role="group" aria-label={t("delete")}>
                  <p className={s.confirmText}>
                    {t("deleteDeckConfirm", { name: deck.fullName, subdecks, notes: deck.noteCount })}
                  </p>
                  {errorAt(rowKey)}
                  <div className={s.inlineActions}>
                    {cancel}
                    <button
                      type="button"
                      className={s.danger}
                      disabled={pending}
                      autoFocus
                      onClick={() =>
                        change(
                          rowKey,
                          () => browse.deleteDeck({ deckId: deck.id }),
                          () => t("done.deckDeleted", { deck: deck.fullName }),
                          () => q.deck !== null && inside(q.deck, deck.fullName) && onPick("")
                        )
                      }
                    >
                      <Icon name="trash" size={18} />
                      {t("delete")}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <h2 className={`${s.sideTitle} ${s.tagsTitle}`}>{t("tags")}</h2>
      <ul className={s.deckList}>
        {tags.length === 0 && <li className={s.sideEmpty}>{t("noTags")}</li>}
        {tags.map((tag) => {
          const isEditing = editing?.kind === "tag" && editing.id === tag.id ? editing.mode : null;
          const rowKey = `tag-${tag.id}`;
          return (
            <li key={tag.id} className={s.deckItem}>
              <div className={s.deckLine}>
                <button
                  type="button"
                  className={s.deckRow}
                  aria-current={q.tag === lower(tag.name) ? "true" : undefined}
                  onClick={() => onPick(formatTerm("tag", tag.name))}
                >
                  <span className={s.tagMark} aria-hidden="true">
                    <Icon name="tag" size={16} />
                  </span>
                  <span className={s.deckName}>{tag.name}</span>
                  <span className={s.count}>{tag.noteCount}</span>
                </button>
                <OptionsMenu
                  label={t("options", { name: tag.name })}
                  items={[
                    { label: t("rename"), icon: "edit", onSelect: () => open({ kind: "tag", id: tag.id, mode: "rename" }, tag.name) },
                    {
                      label: t("delete"),
                      icon: "trash",
                      danger: true,
                      onSelect: () => open({ kind: "tag", id: tag.id, mode: "delete" }),
                    },
                  ]}
                />
              </div>

              {isEditing === "rename" && (
                <form
                  className={s.inline}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = draft.trim();
                    change(
                      rowKey,
                      () => browse.renameTag({ tagId: tag.id, name }),
                      () => t("done.tagRenamed", { tag: name }),
                      () => q.tag === lower(tag.name) && onPick(formatTerm("tag", name))
                    );
                  }}
                >
                  <label className={s.inlineLabel} htmlFor={`${id}-${tag.id}`}>
                    {t("renameLabel", { name: tag.name })}
                  </label>
                  <input
                    id={`${id}-${tag.id}`}
                    className={s.input}
                    value={draft}
                    autoComplete="off"
                    autoFocus
                    maxLength={100}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && open(null)}
                  />
                  {errorAt(rowKey)}
                  <div className={s.inlineActions}>
                    {cancel}
                    <button type="submit" className={s.primary} disabled={pending || draft.trim() === ""}>
                      {t("save")}
                    </button>
                  </div>
                </form>
              )}

              {isEditing === "delete" && (
                <div className={s.inline} role="group" aria-label={t("delete")}>
                  <p className={s.confirmText}>{t("deleteTagConfirm", { name: tag.name, count: tag.noteCount })}</p>
                  {errorAt(rowKey)}
                  <div className={s.inlineActions}>
                    {cancel}
                    <button
                      type="button"
                      className={s.danger}
                      disabled={pending}
                      autoFocus
                      onClick={() =>
                        change(
                          rowKey,
                          () => browse.deleteTag({ tagId: tag.id }),
                          () => t("done.tagDeleted", { tag: tag.name }),
                          () => q.tag === lower(tag.name) && onPick("")
                        )
                      }
                    >
                      <Icon name="trash" size={18} />
                      {t("delete")}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
