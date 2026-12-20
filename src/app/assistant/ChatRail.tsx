"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAppEnv } from "@/components/AppEnv";
import { chatFromPath } from "@/lib/paths";
import s from "./assistant.module.css";

/**
 * The Assistant's Chats in the laptop rail, as in Claude's sidebar: newest
 * first, the open one marked. A Chat opens with one click.
 */
export function ChatRail({
  chats,
  openId,
}: {
  chats: { id: string; title: string | null }[];
  openId: string | null;
}) {
  const t = useTranslations("assistant");
  const { paths } = useAppEnv();
  // The panel changes the path without a navigation (New Chat, a first message): follow the URL.
  const inPath = chatFromPath(usePathname(), paths.base);
  const current = inPath === "new" ? null : (inPath ?? openId);
  return (
    <nav className={s.rail} aria-label={t("recentChats")}>
      <h2 className={s.railHeading}>{t("recentChats")}</h2>
      {chats.length === 0 ? (
        <p className={s.railEmpty}>{t("noChats")}</p>
      ) : (
        <ul className={s.railList}>
          {chats.map((c) => (
            <li key={c.id}>
              <Link
                href={paths.assistant(c.id)}
                className={s.railChat}
                aria-current={c.id === current ? "page" : undefined}
                title={c.title || t("untitled")}
              >
                {c.title || t("untitled")}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
