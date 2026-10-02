import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import { deckLine } from "@/lib/deck-lines";
import s from "./home.module.css";

/**
 * Study: the Home action (DESIGN.md Buttons). A full-width forget-me-not line
 * block with a stacked sign, a count pill and an arrow. At the end of the line
 * it takes the next Deck's colour instead (`inDeckColour`).
 */
export function StudyButton({
  deck,
  label,
  floating,
  inDeckColour,
}: {
  deck: { id: string; fullName: string; count: number };
  label: { primary: string; secondary: string; otherLocale: string };
  floating?: boolean;
  inDeckColour?: boolean;
}) {
  return (
    <Link
      href={`/study/${deck.id}`}
      className={s.study}
      data-floating={floating ? "" : undefined}
      style={inDeckColour ? ({ "--study-line": `var(${deckLine(deck.fullName)})` } as React.CSSProperties) : undefined}
    >
      <Sign {...label} />
      <span className={`${s.studyCount} num`}>{deck.count}</span>
      <Icon name="arrow" size={22} />
    </Link>
  );
}
