"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import { OptionsMenu } from "@/components/OptionsMenu";
import s from "./assistant.module.css";

export type ChatMode = "rename" | "delete";

/**
 * The ⋯ menu of one Chat in a Chat list (Rename, Delete) and the inline editor
 * it opens: a rename field in place of the row, or a delete confirmation under
 * it. The list owns `mode`, so only one row is open at a time. Renders the
 * row's pieces side by side: the parent lays them out (and hides its own link
 * while renaming).
 */
export function ChatActions({
  chat,
  isOpen,
  variant,
  mode,
  onMode,
  onRenamed,
  onDeleted,
}: {
  chat: { id: string; title: string | null; undoableDeletes: number };
  /** This is the Chat open in the panel. */
  isOpen: boolean;
  variant: "rail" | "list";
  mode: ChatMode | null;
  onMode: (mode: ChatMode | null) => void;
  onRenamed: (title: string | null) => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("assistant");
  const { assistant } = useAppEnv();
  const name = chat.title || t("untitled");
  const [value, setValue] = useState(chat.title ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Set when an editor is closed by Cancel or Escape: focus goes back to the ⋯ button.
  const refocus = useRef(false);

  const close = () => {
    refocus.current = true;
    setFailed(false);
    onMode(null);
  };
  useEffect(() => {
    if (mode === null && refocus.current) {
      refocus.current = false;
      host.current?.querySelector("button")?.focus();
    }
  }, [mode]);
  useEffect(() => {
    if (mode === "rename") field.current?.select();
  }, [mode]);

  const open = (next: ChatMode) => {
    setValue(chat.title ?? "");
    setFailed(false);
    onMode(next);
  };

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const title = value.trim();
    setBusy(true);
    const done = await assistant.renameChat(chat.id, title).catch(() => false);
    setBusy(false);
    if (!done) return setFailed(true);
    setFailed(false);
    onMode(null);
    onRenamed(title === "" ? null : title);
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    const done = await assistant.deleteChat(chat.id).catch(() => false);
    setBusy(false);
    if (!done) return setFailed(true);
    onDeleted();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && !busy) {
      e.stopPropagation();
      close();
    }
  };

  return (
    <div className={s.chatActions} ref={host} data-variant={variant} data-open={isOpen ? "" : undefined}>
      {mode !== "rename" && (
        <OptionsMenu
          className={variant === "rail" ? s.railMenu : undefined}
          label={t("chatOptions", { name })}
          items={[
            { label: t("renameChat"), icon: "edit", onSelect: () => open("rename") },
            { label: t("deleteChat"), icon: "trash", danger: true, onSelect: () => open("delete") },
          ]}
        />
      )}
      {mode === "rename" && (
        <form className={s.chatEdit} onSubmit={rename} onKeyDown={onKeyDown}>
          <input
            ref={field}
            className={s.chatInput}
            aria-label={t("renameChatLabel")}
            value={value}
            maxLength={80}
            autoFocus
            disabled={busy}
            onChange={(e) => setValue(e.target.value)}
          />
          {failed && (
            <p className={s.chatFailed} role="alert">
              {t("chatActionFailed")}
            </p>
          )}
          <div className={s.chatButtons}>
            <button type="button" className={s.chatGhost} disabled={busy} onClick={close}>
              {t("cancel")}
            </button>
            <button type="submit" className={s.chatPrimary} disabled={busy}>
              {t("save")}
            </button>
          </div>
        </form>
      )}
      {mode === "delete" && (
        <div className={s.chatConfirm} role="group" aria-label={t("deleteChat")} onKeyDown={onKeyDown}>
          <p className={s.chatConfirmText}>
            <strong>{t("deleteChatConfirm")}</strong>{" "}
            {chat.undoableDeletes > 0 ? t("deleteChatLosesDeletes", { count: chat.undoableDeletes }) : t("deleteChatNote")}
          </p>
          {failed && (
            <p className={s.chatFailed} role="alert">
              {t("chatActionFailed")}
            </p>
          )}
          <div className={s.chatButtons}>
            <button type="button" className={s.chatGhost} disabled={busy} onClick={close}>
              {t("cancel")}
            </button>
            <button type="button" className={s.chatDanger} disabled={busy} autoFocus onClick={remove}>
              <Icon name="trash" size={16} />
              {t("delete")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
