import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import { appPaths } from "@/lib/paths";
import { Board } from "./Board";
import { RouteMap } from "./RouteMap";
import type { HomeDeck, HomeSigns } from "./types";
import s from "./home.module.css";

/**
 * Home's content: the platform board beside the route map. Renders on the
 * server (Home) and in the browser (the demo), so its signs come in as props.
 */
export function HomeContent({
  decks,
  timeZone,
  signs,
  base = "",
}: {
  decks: HomeDeck[];
  timeZone: string;
  signs: HomeSigns;
  /** Path prefix: "" in the app, "/demo" in the demo (src/lib/paths.ts). */
  base?: string;
}) {
  const t = useTranslations("home");
  const next = decks.find((d) => d.newCount + d.dueCount > 0);

  return (
    <div className={s.home}>
      <div className={s.left}>
        <Board decks={decks} timeZone={timeZone} signs={signs} base={base} />
      </div>
      <section aria-labelledby="routes-h">
        <div className={s.routesHead}>
          <h2 id="routes-h" className={s.routesTitle}>
            <Sign {...signs.myDecks} />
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
            <Link href={appPaths(base).newNote()} className={s.firstRunAdd}>
              <Icon name="plus" size={20} />
              {t("addFirst")}
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
