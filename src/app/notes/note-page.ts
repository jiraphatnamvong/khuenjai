import { CardState, studyDay } from "@/lib/core";
import type { CardStatus } from "./NoteEditor";

/**
 * Only our own relative paths, so ?from= can't send anyone to another site.
 * Browsers drop tabs and newlines from URLs ("/\t/evil.com" becomes
 * "//evil.com"), so any control character is refused too.
 */
export function safeReturnTo(from: string | string[] | undefined, fallback = "/"): string {
  if (typeof from !== "string" || !from.startsWith("/") || from.startsWith("//") || from.startsWith("/\\")) return fallback;
  return /[\u0000-\u001f\u007f]/.test(from) ? fallback : from;
}

const DAY_MS = 24 * 60 * 60 * 1000;

type StatusText = {
  (key: "cardSuspended" | "cardNew" | "cardDueToday"): string;
  (key: "cardDueIn", values: { days: number }): string;
};

/** Each Card's status for the Edit page, in the User's study days (a new day starts at 4:00). */
export function cardStatuses(
  cards: { ord: number; suspended: boolean; state: number; due: Date }[],
  { timeZone, now = new Date(), t }: { timeZone: string; now?: Date; t: StatusText }
): CardStatus[] {
  const today = studyDay(now, timeZone);
  return cards.map((card) => {
    let status: string;
    if (card.suspended) status = t("cardSuspended");
    else if (card.state === CardState.New) status = t("cardNew");
    else if (card.due < today.end) status = t("cardDueToday");
    else status = t("cardDueIn", { days: Math.floor((card.due.getTime() - today.end.getTime()) / DAY_MS) + 1 });
    return { ord: card.ord, status };
  });
}
