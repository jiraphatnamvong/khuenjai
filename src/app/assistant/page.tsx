import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/shell/AppShell";
import { getDb } from "@/db";
import { assistantConfigured } from "@/lib/assistant/config";
import { requireUser } from "@/lib/auth/session";
import { usageDay } from "@/lib/core";
import { getChatView, getUsage, listChats, type ChatView } from "@/lib/data/assistant";
import { getDeckTree } from "@/lib/data/decks";
import { NotFoundError } from "@/lib/data/notes";
import { getSignTranslations } from "@/lib/i18n/sign";
import { HomeContent, toHomeDecks } from "../home/HomeView";
import { AssistantPanel } from "./AssistantPanel";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assistant");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/**
 * The Assistant: its panel docked beside Home on laptops (Home stays live, so
 * new Notes show up in the counts), full screen above the tab bar on phones.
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
  const [tree, chats, used, namedChat] = await Promise.all([
    getDeckTree(db, { userId: user.id, timeZone: user.timeZone, now }),
    listChats(db, user.id),
    getUsage(db, { userId: user.id, day: usageDay(now, user.timeZone).key }),
    loadChat(named),
  ]);
  const chat = named ? namedChat : requested === "new" ? null : await loadChat(chats[0]?.id);
  const sign = await getSignTranslations("assistant");

  return (
    <AppShell
      current="assistant"
      user={user}
      panel={
        <AssistantPanel
          key={chat?.id ?? "new"}
          initialChat={chat}
          chats={chats}
          used={used}
          limit={user.usageLimit}
          configured={assistantConfigured()}
          title={sign("title")}
        />
      }
    >
      <HomeContent decks={toHomeDecks(tree)} timeZone={user.timeZone} />
    </AppShell>
  );
}
