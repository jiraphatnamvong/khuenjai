"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { chatFromPath } from "@/lib/paths";
import { ChatActions, type ChatMode } from "./ChatActions";
import s from "./assistant.module.css";

/**
 * The Assistant's Chats in the laptop rail, as in Claude's sidebar: newest
 * first, the open one marked. A Chat opens with one click; its ⋯ menu renames
 * or deletes it.
 */
export function ChatRail({
  chats,
  openId,
}: {
  chats: { id: string; title: string | null; undoableDeletes: number }[];
  openId: string | null;
}) {
  const t = useTranslations("assistant");
  const router = useRouter();
  const { paths } = useAppEnv();
  // The panel changes the path without a navigation (New Chat, a first message): follow the URL.
  const inPath = chatFromPath(usePathname(), paths.base);
  const current = inPath === "new" ? null : (inPath ?? openId);
  // Applied over `chats` so the rail follows at once, even while the props are stale.
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [renamed, setRenamed] = useState<Map<string, string | null>>(() => new Map());
  const [editing, setEditing] = useState<{ id: string; mode: ChatMode } | null>(null);
  const shown = chats.filter((c) => !removed.has(c.id)).map((c) => (renamed.has(c.id) ? { ...c, title: renamed.get(c.id) ?? null } : c));
  return (
    <nav className={s.rail} aria-label={t("recentChats")}>
      <h2 className={s.railHeading}>{t("recentChats")}</h2>
      {shown.length === 0 ? (
        <p className={s.railEmpty}>{t("noChats")}</p>
      ) : (
        <ul className={s.railList}>
          {shown.map((c) => {
            const mode = editing?.id === c.id ? editing.mode : null;
            const isOpen = c.id === current;
            return (
              <li key={c.id} className={s.railItem} data-current={isOpen ? "" : undefined} data-editing={mode ? "" : undefined}>
                {mode !== "rename" && (
                  <Link
                    href={paths.assistant(c.id)}
                    className={s.railChat}
                    aria-current={isOpen ? "page" : undefined}
                    title={c.title || t("untitled")}
                  >
                    {c.title || t("untitled")}
                  </Link>
                )}
                <ChatActions
                  chat={c}
                  isOpen={isOpen}
                  variant="rail"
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
      )}
    </nav>
  );
}
