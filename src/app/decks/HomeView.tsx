import { AppShell } from "@/components/shell/AppShell";
import type { CurrentUser } from "@/lib/auth/session";
import { fillSign } from "@/lib/i18n/fill-sign";
import { getSignTranslations } from "@/lib/i18n/sign";
import { appPaths } from "@/lib/paths";
import { AddShortcut } from "../AddShortcut";
import { HomeContent } from "./HomeContent";
import { StudyButton } from "./StudyButton";
import type { HomeDeck, HomeSigns } from "./types";

export { toHomeDecks } from "./home-decks";

/** Home's stacked signs in both languages; studyDeck keeps "{deck}" for the Board to fill. */
export async function getHomeSigns(): Promise<HomeSigns> {
  const sign = await getSignTranslations("home");
  return {
    dueToday: sign("dueToday"),
    cards: sign("cards"),
    myDecks: sign("myDecks"),
    studyDeck: sign("studyDeck", { deck: "{deck}" }),
  };
}

/** Home: the platform board beside the route map, the Study button in thumb reach on phones. */
export async function HomeView({ user, decks }: { user: CurrentUser; decks: HomeDeck[] }) {
  const signs = await getHomeSigns();
  const next = decks.find((d) => d.newCount + d.dueCount > 0);
  return (
    <AppShell
      current="home"
      user={user}
      dock={
        next && (
          <StudyButton
            floating
            deck={{
              id: next.id,
              fullName: next.fullName,
              count: next.newCount + next.dueCount,
            }}
            href={appPaths().study(next.id)}
            label={fillSign(signs.studyDeck, { deck: next.name })}
          />
        )
      }
    >
      <HomeContent decks={decks} timeZone={user.timeZone} signs={signs} />
      <AddShortcut />
    </AppShell>
  );
}
