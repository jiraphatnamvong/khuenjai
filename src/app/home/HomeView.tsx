import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import { AppShell } from "@/components/shell/AppShell";
import type { CurrentUser } from "@/lib/auth/session";
import { getSignTranslations } from "@/lib/i18n/sign";
import type { DeckTreeNode } from "@/lib/core";
import type { DeckWithCounts } from "@/lib/data/decks";
import { AddShortcut } from "../AddShortcut";
import { Board } from "./Board";
import { RouteMap } from "./RouteMap";
import { StudyButton } from "./StudyButton";
import type { HomeDeck, HomeStation } from "./types";
import s from "./home.module.css";

function station(node: DeckTreeNode<DeckWithCounts>): HomeStation {
  const { deck } = node;
  return {
    id: deck.id,
    name: deck.name,
    fullName: node.fullName,
    newCount: deck.counts.new,
    dueCount: deck.counts.learning + deck.counts.due,
    cardTotal: deck.cardTotal,
  };
}

function descendants(node: DeckTreeNode<DeckWithCounts>): HomeStation[] {
  return node.children.flatMap((child) => [station(child), ...descendants(child)]);
}

/** The Deck tree as Home shows it: top-level Decks as lines, every Subdeck below as a station. */
export function toHomeDecks(tree: DeckTreeNode<DeckWithCounts>[]): HomeDeck[] {
  return tree.map((node) => ({
    ...station(node),
    dueTomorrow: node.deck.dueTomorrow,
    stations: descendants(node),
  }));
}

/** Home's content: the platform board beside the route map. Also shown beside the Assistant on laptops. */
export async function HomeContent({ decks, timeZone }: { decks: HomeDeck[]; timeZone: string }) {
  const t = await getTranslations("home");
  const sign = await getSignTranslations("home");
  const next = decks.find((d) => d.newCount + d.dueCount > 0);

  return (
    <div className={s.home}>
      <div className={s.left}>
        <Board decks={decks} timeZone={timeZone} />
      </div>
      <section aria-labelledby="routes-h">
        <div className={s.routesHead}>
          <h2 id="routes-h" className={s.routesTitle}>
            <Sign {...sign("myDecks")} />
          </h2>
        </div>
        {decks.length > 0 ? (
          <>
            <RouteMap decks={decks} initialOpen={next?.id ?? decks[0].id} />
            <div className={s.legend}>
              <span>
                <i className={s.key} style={{ background: "var(--count-new)" }} />
                {t("new")}
              </span>
              <span>
                <i className={s.key} style={{ background: "var(--count-due)" }} />
                {t("due")}
              </span>
            </div>
          </>
        ) : (
          <div className={s.firstRun}>
            <h3>{t("noDecksTitle")}</h3>
            <p>{t("noDecksMsg")}</p>
            <Link href="/notes/new" className={s.firstRunAdd}>
              <Icon name="plus" size={20} />
              {t("addFirst")}
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

/** Home: the platform board beside the route map, the Study button in thumb reach on phones. */
export async function HomeView({ user, decks }: { user: CurrentUser; decks: HomeDeck[] }) {
  const sign = await getSignTranslations("home");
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
            label={sign("studyDeck", { deck: next.name })}
          />
        )
      }
    >
      <HomeContent decks={decks} timeZone={user.timeZone} />
      <AddShortcut />
    </AppShell>
  );
}
