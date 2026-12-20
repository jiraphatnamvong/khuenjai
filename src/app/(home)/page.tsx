import type { Metadata } from "next";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { getDeckTree } from "@/lib/data/decks";
import { HomeView, toHomeDecks } from "../home/HomeView";
import { Landing, landingMetadata } from "../landing/Landing";

/**
 * Signed out: the public homepage, the one page search engines may index.
 * Signed in: Home, the Board (the root layout keeps it noindex).
 */
export async function generateMetadata(): Promise<Metadata> {
  return (await getCurrentUser()) ? {} : landingMetadata();
}

/** Home: what is Due today, and every Deck as a line on the route map. */
export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) return <Landing />;
  const tree = await getDeckTree(getDb(), { userId: user.id, timeZone: user.timeZone, now: new Date() });
  return <HomeView user={user} decks={toHomeDecks(tree)} />;
}
