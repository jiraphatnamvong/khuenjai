import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { getDeckTree } from "@/lib/data/decks";
import { HomeView, toHomeDecks } from "./HomeView";

/** Home: what is Due today, and every Deck as a line on the route map (Anki's "Decks" screen). */
export default async function DecksPage() {
  const user = await requireUser();
  const tree = await getDeckTree(getDb(), { userId: user.id, timeZone: user.timeZone, now: new Date() });
  return <HomeView user={user} decks={toHomeDecks(tree)} />;
}
