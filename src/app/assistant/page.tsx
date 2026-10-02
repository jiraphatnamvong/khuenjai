import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/shell/AppShell";
import { getDb } from "@/db";
import { assistantConfigured } from "@/lib/assistant/config";
import { requireUser } from "@/lib/auth/session";
import { usageDay } from "@/lib/core";
import { getChatView, getUsage, listChats, type ChatView } from "@/lib/data/assistant";
import { NotFoundError, getNoteCards } from "@/lib/data/notes";
import { getSignTranslations } from "@/lib/i18n/sign";
import { AssistantPanel } from "./AssistantPanel";
import { ChatRail } from "./ChatRail";
import { turnNoteIds } from "./turn-notes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assistant");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/**
 * The Assistant: a full page in two halves (the Chat, and the Cards it made)
 * beside the rail on laptops; one half at a time above the tab bar on phones.
 * Opens the latest Chat unless ?chat= names one, or "new".
 */
export default async function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  const user = await requireUser();
  const db = getDb();
  const now = new Date();
  const requested = (await searchParams).chat;

  const loadChat = async (chatId: string | undefined): Promise<ChatView | null> => {
    if (!chatId) return null;
    try {
      return await getChatView(db, { userId: user.id, chatId });
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  };
  // A Chat named in the URL loads together with the rest; the latest one needs the list first.
  const named = typeof requested === "string" && requested !== "new" ? requested : undefined;
  const [chats, used, namedChat] = await Promise.all([
    listChats(db, user.id),
    getUsage(db, { userId: user.id, day: usageDay(now, user.timeZone).key }),
    loadChat(named),
  ]);
  const chat = named ? namedChat : requested === "new" ? null : await loadChat(chats[0]?.id);
  const cards = chat ? await getNoteCards(db, { userId: user.id, noteIds: chat.turns.flatMap(turnNoteIds) }) : [];
  const sign = await getSignTranslations("assistant");

  return (
    <AppShell
      current="assistant"
      user={user}
      railExtra={<ChatRail chats={chats} openId={chat?.id ?? null} />}
      panel={
        <AssistantPanel
          key={chat?.id ?? "new"}
          initialChat={chat}
          initialCards={cards}
          chats={chats}
          used={used}
          limit={user.usageLimit}
          configured={assistantConfigured()}
          title={sign("title")}
        />
      }
    >
      {null}
    </AppShell>
  );
}
