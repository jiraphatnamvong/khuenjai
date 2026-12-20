import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/Icon";
import { LineBadge } from "@/components/LineBadge";
import type { SharedDeck } from "@/lib/data/share";
import { deckLine } from "@/lib/deck-lines";
import { AddCopy } from "./AddCopy";
import s from "./share.module.css";

/** The shared Deck as the start of a line, its counts, and Add (or a note that it is your own); or "turned off". */
export async function SharedDeckView({
  deck,
  isOwn,
  token,
}: {
  deck: SharedDeck | null;
  isOwn: boolean;
  token: string;
}) {
  const t = await getTranslations("share");
  return (
    <div className={s.page}>
      {!deck ? (
        <section className={s.panel}>
          <h1 className={s.title}>{t("offTitle")}</h1>
          <p className={s.text}>{t("offMsg")}</p>
          <Link href="/decks" className={s.ghost}>
            {t("home")}
          </Link>
        </section>
      ) : (
        <section
          className={s.panel}
          style={{ "--line": `var(${deckLine(deck.deckName)})` } as React.CSSProperties}
          aria-labelledby="share-h"
        >
          <div className={s.terminus} aria-hidden="true">
            <LineBadge deckName={deck.deckName} />
            <span className={s.line} />
          </div>
          <p className={s.from}>{t("from", { name: deck.ownerName })}</p>
          <h1 id="share-h" className={s.title}>
            {deck.deckName}
          </h1>
          <dl className={s.stats}>
            <div>
              <dt>{t("notes")}</dt>
              <dd className="num">{deck.noteCount}</dd>
            </div>
            <div>
              <dt>{t("subdecks")}</dt>
              <dd className="num">{deck.subdeckCount}</dd>
            </div>
          </dl>
          <p className={s.text}>{t("explain")}</p>
          {isOwn ? (
            <p className={s.own}>
              <Icon name="notice" size={18} />
              {t("own")}
            </p>
          ) : (
            <AddCopy token={token} />
          )}
        </section>
      )}
    </div>
  );
}
