import { deckCode, deckLine } from "@/lib/deck-lines";

/**
 * A Deck's round line badge (DESIGN.md "Line badge"): its line colour and
 * short code, with a knockout ring in the surface colour it sits on.
 */
export function LineBadge({ deckName, small, className }: { deckName: string; small?: boolean; className?: string }) {
  return (
    <span
      className={["line-badge", small ? "line-badge-sm" : "", className].filter(Boolean).join(" ")}
      style={{ "--line": `var(${deckLine(deckName)})` } as React.CSSProperties}
      aria-hidden="true"
    >
      {deckCode(deckName)}
    </span>
  );
}
