import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppShell } from "@/components/shell/AppShell";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { ShareLinkError, getSharedDeck, type SharedDeck } from "@/lib/data/share";
import { appPaths } from "@/lib/paths";
import { SharedDeckView } from "./SharedDeckView";

/** Copying a big Deck (about 2,000 Notes, with pictures) can take longer than the default. */
export const maxDuration = 60;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("share");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/**
 * A Share Link: the Deck someone shares, and "Add to my Decks" for a copy of
 * one's own (Notes only, no study history). Only for people who already have
 * an account; a signed-out visitor signs in first and comes back here.
 */
export default async function SharePage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(appPaths().signIn(`/share/${encodeURIComponent(token)}`));
  let deck: SharedDeck | null = null;
  try {
    deck = await getSharedDeck(getDb(), token);
  } catch (error) {
    if (!(error instanceof ShareLinkError)) throw error;
  }

  return (
    <AppShell current="browse" user={user}>
      <SharedDeckView deck={deck} isOwn={deck?.ownerId === user.id} token={token} />
    </AppShell>
  );
}
