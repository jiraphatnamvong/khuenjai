"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Fragment, useCallback, useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { Emblem } from "@/components/Emblem";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import type { AssistantEvent } from "@/lib/assistant/run-turn";
import type { ChatView } from "@/lib/data/assistant";
import type { NoteCard } from "@/lib/data/notes";
import { useAppEnv } from "@/components/AppEnv";
import { chatFromPath } from "@/lib/paths";
import { prepareSource, sourceKind } from "./attach";
import { CardsPane } from "./CardsPane";
import { ChatActions, type ChatMode } from "./ChatActions";
import { ChangesLine, Suggestions } from "./ChangesLine";
import { paneCardCount, paneGroups, turnNoteIds, undoableDeletes } from "./turn-notes";
import s from "./assistant.module.css";

type SignLabel = { primary: string; secondary: string; otherLocale: string };
type ErrorCode = Extract<AssistantEvent, { type: "error" }>["code"] | "signed_out" | "offline";
type Live = {
  text: string;
  reply: string;
  activity: Extract<AssistantEvent, { type: "activity" }> | null;
  source: { kind: "pdf" | "image"; name: string } | null;
};

/** A Source chip: the file's name (and page count) on a message, signage style. */
function SourceChip({ kind, name, pages }: { kind: "pdf" | "image"; name: string; pages?: number | null }) {
  const t = useTranslations("assistant");
  return (
    <span className={s.chip}>
      <Icon name={kind === "pdf" ? "doc" : "image"} size={18} />
      <span className={s.chipName}>{name}</span>
      {pages ? <small>{t("pages", { count: pages })}</small> : null}
    </span>
  );
}

/** Replies are short plain text; this keeps paragraphs, "- " lists and **bold** without rendering HTML. */
function ReplyText({ text }: { text: string }) {
  const inline = (line: string) =>
    line
      .split(/(\*\*[^*]+\*\*)/g)
      .map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <b key={i}>{part.slice(2, -2)}</b>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      );
  return (
    <div className={s.reply}>
      {text
        .trim()
        .split(/\n{2,}/)
        .map((block, i) => {
          const lines = block.split("\n");
          if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
            return (
              <ul key={i}>
                {lines.map((l, j) => (
                  <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ""))}</li>
                ))}
              </ul>
            );
          }
          return (
            <p key={i}>
              {lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(l)}
                </Fragment>
              ))}
            </p>
          );
        })}
    </div>
  );
}

/**
 * Earlier Chats, the most recent first, in place of the thread. A row opens
 * that Chat; the open one is marked, and choosing it just closes the list.
 */
function ChatList({ chats, openId, onClose }: { chats: ChatSummary[]; openId: string | null; onClose: () => void }) {
  const t = useTranslations("assistant");
  const format = useFormatter();
  const router = useRouter();
  const { paths } = useAppEnv();
  // Applied over `chats` so the list follows at once, even while the props are stale.
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [renamed, setRenamed] = useState<Map<string, string | null>>(() => new Map());
  const [editing, setEditing] = useState<{ id: string; mode: ChatMode } | null>(null);
  // "Today" is judged in the same time zone the date is shown in.
  const day = (date: Date) => format.dateTime(date, { dateStyle: "short" });
  const when = (date: Date) => {
    const today = day(new Date()) === day(date);
    return today
      ? format.dateTime(date, { hour: "2-digit", minute: "2-digit" })
      : format.dateTime(date, { day: "numeric", month: "short", year: "numeric" });
  };
  const shown = chats.filter((c) => !removed.has(c.id)).map((c) => (renamed.has(c.id) ? { ...c, title: renamed.get(c.id) ?? null } : c));
  if (shown.length === 0) return <p className={s.chatsEmpty}>{t("noChats")}</p>;
  return (
    <nav aria-label={t("chats")}>
      <ul className={s.chats}>
        {shown.map((c) => {
          const mode = editing?.id === c.id ? editing.mode : null;
          const isOpen = c.id === openId;
          return (
            <li key={c.id} className={s.chatItem}>
              {mode !== "rename" && (
                <Link
                  href={paths.assistant(c.id)}
                  className={s.chatRow}
                  aria-current={isOpen ? "page" : undefined}
                  onClick={isOpen ? onClose : undefined}
                >
                  <span className={s.chatTitle}>{c.title || t("untitled")}</span>
                  <span className={s.chatWhen}>{isOpen ? t("openNow") : when(new Date(c.updatedAt))}</span>
                  <Icon name="arrow" size={18} className={s.chatArrow} />
                </Link>
              )}
              <ChatActions
                chat={c}
                isOpen={isOpen}
                variant="list"
                mode={mode}
                onMode={(next) => setEditing(next ? { id: c.id, mode: next } : null)}
                onRenamed={(title) => {
                  setRenamed((m) => new Map(m).set(c.id, title));
                  router.refresh();
                  window.dispatchEvent(new CustomEvent("khuenjai:chat-renamed", { detail: { chatId: c.id, title } }));
                }}
                onDeleted={() => {
                  setEditing(null);
                  setRemoved((r) => new Set(r).add(c.id));
                  if (isOpen) router.replace(paths.assistant());
                  else router.refresh();
                }}
              />
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type ChatSummary = { id: string; title: string | null; updatedAt: Date; undoableDeletes: number };

/**
 * The Assistant (DESIGN.md "Assistant"): a full page in two halves. Left,
 * the Chat: header with the Usage left, earlier Chats and New Chat; the
 * thread as signage rows with one changes line per reply; the composer.
 * Right, the Cards pane: every Note the Chat made or changed, as Cards,
 * filling in live while the Assistant works. On a phone the two halves are
 * one at a time, switched in the header. Requests stream from POST /api/assistant.
 */
export function AssistantPanel({
  initialChat,
  initialCards,
  chats,
  used,
  limit,
  configured,
  title,
}: {
  initialChat: ChatView | null;
  /** Card previews of the Notes in initialChat. */
  initialCards: NoteCard[];
  /** Every Chat of the User, the most recent first. */
  chats: ChatSummary[];
  used: number;
  limit: number;
  configured: boolean;
  title: SignLabel;
}) {
  const t = useTranslations("assistant");
  const router = useRouter();
  const { paths, assistant, features } = useAppEnv();
  const [chat, setChat] = useState<ChatView | null>(initialChat);
  const [usedToday, setUsedToday] = useState(used);
  const [draft, setDraft] = useState("");
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<ErrorCode | null>(configured ? null : "not_configured");
  const [busyTurn, setBusyTurn] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // A Source goes with one message; the browser keeps the last one so "use again" can resend it.
  const [attached, setAttached] = useState<File | null>(null);
  const [lastSource, setLastSource] = useState<File | null>(null);
  const [reuse, setReuse] = useState(false);
  const [showChats, setShowChats] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cards, setCards] = useState(() => new Map(initialCards.map((c) => [c.id, c])));
  const [focusTurn, setFocusTurn] = useState<{ id: string; at: number } | null>(null);
  // Phones show one half at a time.
  const [view, setView] = useState<"chat" | "cards">("chat");
  const liveRefresh = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The request being streamed: shown from `live`, so it is left out of chat.turns until done.
  const [liveTurnId, setLiveTurnId] = useState<string | null>(null);
  const stream = useRef<AbortController | null>(null);

  // Leaving the page mid-request: stop reading the stream and the live refreshes
  // (the server finishes the request on its own; the Chat shows it next time).
  useEffect(
    () => () => {
      stream.current?.abort();
      if (liveRefresh.current) clearTimeout(liveRefresh.current);
    },
    []
  );
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const left = Math.max(0, limit - usedToday);
  const sending = live !== null;
  const from = paths.assistant(chat?.id);

  // Keep the newest message in view as the reply streams in.
  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [live?.reply, live?.activity, chat?.turns.length]);

  const autosize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  /** The Chat and its Cards from the server; the rest of the page refreshes too. */
  const reload = useCallback(
    async (chatId: string, refreshPage = true, stillWanted: () => boolean = () => true) => {
      const fresh = await assistant.chatView(chatId).catch(() => null);
      if (!fresh || !stillWanted()) return;
      setChat(fresh);
      const ids = fresh.turns.flatMap(turnNoteIds);
      const found = await assistant.noteCards(ids).catch(() => null);
      if (found) setCards(new Map(found.map((c) => [c.id, c])));
      if (refreshPage) router.refresh();
    },
    [router, assistant]
  );

  // New Chat and a first message change the URL without a navigation, so the
  // router still holds the page it last rendered. A link back to that page's
  // Chat is then no navigation at all: open the Chat the URL names here. Only
  // a change of URL does this (New Chat empties the panel before its URL
  // catches up), and a Chat that loads after the URL moved on is dropped.
  const inPath = chatFromPath(usePathname(), paths.base);
  const urlChat = useRef(inPath);
  const openFromUrl = useEffectEvent((chatId: string) => {
    if (chatId === chat?.id || stream.current) return;
    void reload(chatId, false, () => urlChat.current === chatId);
  });
  useEffect(() => {
    urlChat.current = inPath;
    if (typeof inPath === "string" && inPath !== "new") openFromUrl(inPath);
  }, [inPath]);

  // A rename made in the rail or the list: the open Chat's header follows.
  useEffect(() => {
    const onRenamed = (e: Event) => {
      const { chatId, title } = (e as CustomEvent<{ chatId: string; title: string | null }>).detail;
      setChat((c) => (c && c.id === chatId ? { ...c, title } : c));
    };
    window.addEventListener("khuenjai:chat-renamed", onRenamed);
    return () => window.removeEventListener("khuenjai:chat-renamed", onRenamed);
  }, []);

  const showCards = (turnId: string) => {
    setFocusTurn({ id: turnId, at: Date.now() });
    setView("cards");
  };

  async function send(text: string) {
    const message = text.trim();
    if (!message || sending || !configured || left === 0) return;
    setError(null);
    const file = attached ?? (reuse ? lastSource : null);
    const kind = file ? sourceKind(file) : null;
    setLive({ text: message, reply: "", activity: null, source: file && kind ? { kind, name: file.name } : null });

    let source;
    if (file) {
      const prepared = await prepareSource(file);
      if ("error" in prepared) {
        setError(prepared.error);
        setLive(null);
        return;
      }
      source = prepared;
    }
    setDraft("");
    if (input.current) input.current.style.height = "auto";
    if (file) setLastSource(file);
    setAttached(null);
    setReuse(false);
    setUsedToday((n) => n + 1);

    let chatId = chat?.id;
    const controller = new AbortController();
    stream.current = controller;
    try {
      await assistant.send({ chatId, text: message, source }, (event) => {
        if (event.type === "turn") {
          chatId = event.chatId;
          setLiveTurnId(event.turnId);
          // The URL follows the Chat without a navigation, so this state is kept.
          window.history.replaceState(null, "", paths.assistant(event.chatId));
        } else if (event.type === "text") {
          setLive((l) => (l ? { ...l, reply: l.reply + event.text, activity: null } : l));
        } else if (event.type === "activity") {
          setLive((l) => (l ? { ...l, activity: event } : l));
        } else if (event.type === "changed" && chatId) {
          // Cards fill in while the Assistant works, at most about once a second.
          const id = chatId;
          liveRefresh.current ??= setTimeout(() => {
            liveRefresh.current = null;
            void reload(id, false);
          }, 900);
        } else if (event.type === "error") {
          setError(event.code);
          if (event.code === "usage_limit") setUsedToday(limit);
          // Give the text back to shorten.
          if (event.code === "demo_too_long") setDraft(message);
          // These stop before the Usage Limit is counted.
          if (
            event.code === "not_configured" ||
            event.code === "chat_full" ||
            event.code === "demo_too_long" ||
            event.code.startsWith("source_")
          ) {
            setUsedToday((n) => Math.max(0, n - 1));
          }
        }
      }, controller.signal);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error && err.message === "signed_out" ? "signed_out" : "offline");
    }
    stream.current = null;
    if (liveRefresh.current) clearTimeout(liveRefresh.current);
    liveRefresh.current = null;
    if (chatId) await reload(chatId);
    setLive(null);
    setLiveTurnId(null);
    input.current?.focus();
  }

  const undo = (turnId: string) =>
    startTransition(async () => {
      if (!chat) return;
      setBusyTurn(turnId);
      await assistant.undoTurn(turnId).catch(() => null);
      await reload(chat.id);
      setBusyTurn(null);
    });

  const decide = (turnId: string) => (suggestionId: string, accept: boolean) =>
    startTransition(async () => {
      if (!chat) return;
      setBusyTurn(turnId);
      await assistant.decideSuggestion(suggestionId, accept).catch(() => null);
      await reload(chat.id);
      setBusyTurn(null);
    });

  const decideAll = (turnId: string) => (accept: boolean) =>
    startTransition(async () => {
      if (!chat) return;
      setBusyTurn(turnId);
      await assistant.decideAllSuggestions(turnId, accept).catch(() => null);
      await reload(chat.id);
      setBusyTurn(null);
    });

  const newChat = () => {
    if (sending || busyTurn) return;
    setShowChats(false);
    setConfirmDelete(false);
    setView("chat");
    setCards(new Map());
    setChat(null);
    setError(configured ? null : "not_configured");
    window.history.replaceState(null, "", paths.assistant("new"));
    input.current?.focus();
  };

  /** Deletes the open Chat, then opens the latest one left (or a new one). */
  const deleteOpenChat = async () => {
    if (!chat || deleting || sending || busyTurn) return;
    setDeleting(true);
    const done = await assistant.deleteChat(chat.id).catch(() => false);
    setDeleting(false);
    setConfirmDelete(false);
    if (done) router.replace(paths.assistant());
  };

  const empty = !chat?.turns.length && !live;
  const blocked = error === "usage_limit" || left === 0;

  const groups = chat ? paneGroups(chat.turns) : [];
  const cardCount = paneCardCount(groups, cards);
  const paneTurns = new Set(groups.map((g) => g.turn.id));

  return (
    <div className={s.workspace} data-view={view}>
      <div className={s.switch} role="group" aria-label={t("viewSwitch")}>
        <button type="button" aria-pressed={view === "chat"} onClick={() => setView("chat")}>
          {t("chatTab")}
        </button>
        <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>
          {t("cardsTab")}
          <span className="num">{cardCount}</span>
        </button>
      </div>
      <section className={s.panel} aria-labelledby="assistant-h">
        <div className={s.top}>
          <header className={s.head}>
            <h1 id="assistant-h" className={s.title}>
              {chat?.title ? <span className={s.chatName}>{chat.title}</span> : <Sign {...title} />}
            </h1>
            <span className={s.usage} title={t("leftTitle", { left, limit })}>
              {t("left", { left, limit })}
            </span>
            <button
              type="button"
              className={`${s.iconButton} ${s.chatsButton}`}
              aria-label={t("chats")}
              title={t("chats")}
              aria-pressed={showChats}
              disabled={sending || busyTurn !== null}
              onClick={() => setShowChats((v) => !v)}
            >
              <Icon name="history" size={20} />
            </button>
            {chat && (
              <button
                type="button"
                className={s.iconButton}
                aria-label={t("deleteChat")}
                title={t("deleteChat")}
                aria-pressed={confirmDelete}
                disabled={sending || busyTurn !== null || deleting}
                onClick={() => setConfirmDelete((v) => !v)}
              >
                <Icon name="trash" size={20} />
              </button>
            )}
            <button
              type="button"
              className={s.ghost}
              onClick={newChat}
              disabled={sending || busyTurn !== null}
              aria-label={t("newChat")}
            >
              <Icon name="plus" size={18} />
              <span className={s.newChatLabel}>{t("newChat")}</span>
            </button>
          </header>

          {confirmDelete && chat && (
            <div className={`${s.ask} ${s.deleteChat}`} role="group" aria-label={t("deleteChat")} data-status="pending">
              <Icon name="trash" size={18} className={s.askMark} />
              <div className={s.askText}>
                <span className={s.askTitle}>{t("deleteChatConfirm")}</span>
                <span className={s.askReason}>
                  {undoableDeletes(chat.turns) > 0
                    ? t("deleteChatLosesDeletes", { count: undoableDeletes(chat.turns) })
                    : t("deleteChatNote")}
                </span>
              </div>
              <div className={s.askButtons}>
                <button type="button" className={s.keep} disabled={deleting} onClick={() => setConfirmDelete(false)}>
                  {t("cancel")}
                </button>
                <button
                  type="button"
                  className={s.delete}
                  disabled={deleting || sending || busyTurn !== null}
                  onClick={deleteOpenChat}
                >
                  {t("delete")}
                </button>
              </div>
            </div>
          )}
        </div>

        {showChats ? (
          <div
            className={s.thread}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowChats(false);
            }}
          >
            <h2 className={s.chatsHeading}>{t("chats")}</h2>
            <ChatList
              // The open Chat's count from its live thread: the page's list can lag a request behind.
              chats={chat ? chats.map((c) => (c.id === chat.id ? { ...c, undoableDeletes: undoableDeletes(chat.turns) } : c)) : chats}
              openId={chat?.id ?? null} onClose={() => setShowChats(false)} />
          </div>
        ) : (
          <div className={s.thread} ref={thread} aria-live="polite">
            {empty ? (
              <div className={s.intro}>
                <h2>{t("introTitle")}</h2>
                <p>{t("introMsg")}</p>
                <ul className={s.starters}>
                  {(["starter1", "starter2", "starter3"] as const).map((key) => (
                    <li key={key}>
                      <button
                        type="button"
                        className={s.starter}
                        disabled={!configured || blocked}
                        onClick={() => {
                          setDraft(t(key));
                          input.current?.focus();
                        }}
                      >
                        {t(key)}
                        <Icon name="arrow" size={18} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <>
                {chat?.turns
                  .map((turn, index) => ({ turn, index }))
                  .filter(({ turn }) => !(live && turn.id === liveTurnId))
                  .map(({ turn, index }) => (
                    <Fragment key={turn.id}>
                      <article className={s.msgUser}>
                        <div className={s.who}>
                          {t("you")}
                          <span className={s.whoRequest}>{t("request", { n: index + 1 })}</span>
                        </div>
                        <div className={s.userBody}>
                          <p>{turn.userText}</p>
                          {turn.source && <SourceChip {...turn.source} />}
                        </div>
                      </article>
                      <article className={s.msgAsst}>
                        <div className={s.who}>
                          <Emblem size={18} />
                          {t("title")}
                        </div>
                        <div className={s.asstBody}>
                          {turn.replyText && <ReplyText text={turn.replyText} />}
                          {turn.status === "error" && <p className={s.turnError}>{t("turnError")}</p>}
                          <ChangesLine
                            turn={turn}
                            from={from}
                            busy={busyTurn === turn.id}
                            onUndo={undo}
                            onShowCards={showCards}
                            hasCards={paneTurns.has(turn.id)}
                            noteExists={(id) => cards.has(id)}
                          />
                          <Suggestions
                            turn={turn}
                            busy={busyTurn === turn.id}
                            onDecide={decide(turn.id)}
                            onDecideAll={decideAll(turn.id)}
                          />
                        </div>
                      </article>
                    </Fragment>
                  ))}
                {live && (
                  <>
                    <article className={s.msgUser}>
                      <div className={s.who}>
                        {t("you")}
                        <span className={s.whoRequest}>
                          {t("request", { n: (chat?.turns.filter((x) => x.id !== liveTurnId).length ?? 0) + 1 })}
                        </span>
                      </div>
                      <div className={s.userBody}>
                        <p>{live.text}</p>
                        {live.source && <SourceChip {...live.source} />}
                      </div>
                    </article>
                    <article className={s.msgAsst}>
                      <div className={s.who}>
                        <Emblem size={18} />
                        {t("title")}
                      </div>
                      <div className={s.asstBody}>
                        {live.reply && <ReplyText text={live.reply} />}
                        <p className={s.writing}>
                          <span className={s.writingLine} aria-hidden="true" />
                          {live.activity
                            ? t(`activity.${live.activity.tool}`, { count: live.activity.count })
                            : live.source && !live.reply
                              ? t("readingSource", { name: live.source.name })
                              : t("writing")}
                        </p>
                      </div>
                    </article>
                  </>
                )}
              </>
            )}
            {error && error !== "usage_limit" && (
              <p className={s.error} role="alert">
                {t(`errors.${error}`, { limit })}
              </p>
            )}
          </div>
        )}

        {showChats ? null : blocked ? (
          <aside className={s.limit} role="status">
            <Icon name="notice" size={22} />
            <div>
              <b>{t("limitTitle")}</b>
              <p>{t("errors.usage_limit", { limit })}</p>
            </div>
          </aside>
        ) : (
          <form
            className={s.composer}
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            {(attached || lastSource) && (
              <div className={s.chips}>
                {attached ? (
                  <span className={s.chip} data-on="">
                    <Icon name={sourceKind(attached) === "pdf" ? "doc" : "image"} size={18} />
                    <span className={s.chipName}>{attached.name}</span>
                    <button
                      type="button"
                      className={s.chipX}
                      aria-label={t("removeSource")}
                      onClick={() => setAttached(null)}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </span>
                ) : (
                  lastSource && (
                    <button
                      type="button"
                      className={s.chip}
                      data-reuse=""
                      aria-pressed={reuse}
                      onClick={() => setReuse((r) => !r)}
                    >
                      <Icon name={reuse ? "check" : sourceKind(lastSource) === "pdf" ? "doc" : "image"} size={18} />
                      <span className={s.chipName}>{lastSource.name}</span>
                      <small>{t("useAgain")}</small>
                    </button>
                  )
                )}
              </div>
            )}
            <div className={s.composerRow}>
              {features.sources && (
                <>
                  <button
                    type="button"
                    className={s.attach}
                    aria-label={t("attach")}
                    title={t("attach")}
                    disabled={sending || !configured}
                    onClick={() => fileInput.current?.click()}
                  >
                    <Icon name="clip" size={22} />
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="application/pdf,image/*"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      if (!sourceKind(file)) return setError("source_unreadable");
                      setError(null);
                      setAttached(file);
                      setReuse(false);
                      input.current?.focus();
                    }}
                  />
                </>
              )}
              <textarea
                ref={input}
                rows={1}
                value={draft}
                placeholder={t("ask")}
                aria-label={t("ask")}
                disabled={!configured}
                onChange={(e) => {
                  setDraft(e.target.value);
                  autosize(e.target);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
              />
              <button
                type="submit"
                className={s.send}
                aria-label={t("send")}
                disabled={sending || !draft.trim() || !configured}
              >
                <Icon name="arrow" size={22} />
              </button>
            </div>
          </form>
        )}
      </section>
      <CardsPane turns={chat?.turns ?? []} cards={cards} focusTurn={focusTurn} from={from} working={sending} />
    </div>
  );
}
