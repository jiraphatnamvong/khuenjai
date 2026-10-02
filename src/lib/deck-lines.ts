/**
 * Every top-level Deck is a transit line (DESIGN.md): a line colour and a
 * round badge with a short code. Subdecks ride their top-level Deck's line.
 * The colour is picked from the Deck's name, so a Deck keeps its line from
 * the moment its name is typed, before it is even saved. Forget-me-not blue
 * (--line-kj) is KhuenJai's own line and is never given to a Deck.
 */
import { DECK_NAME_SEPARATOR } from "@/lib/core";

export const DECK_LINES = ["--line-green", "--line-pink", "--line-purple", "--line-orange", "--line-darkgreen"] as const;
export type DeckLine = (typeof DECK_LINES)[number];

function rootName(fullName: string): string {
  return fullName.split(DECK_NAME_SEPARATOR)[0].trim();
}

/** FNV-1a: a small, stable string hash. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The line colour token of the Deck this full name belongs to. */
export function deckLine(fullName: string): DeckLine {
  return DECK_LINES[hash(rootName(fullName).toLocaleLowerCase()) % DECK_LINES.length];
}

const graphemes = (text: string) =>
  Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);

/**
 * The badge code: the initials of the first two words ("Phrasal verbs" → PV),
 * or the first two letters of a single word (English → EN, ภาษาไทย → ภา),
 * upper-cased. Japanese and Chinese names keep one character (日本語 → 日).
 */
export function deckCode(fullName: string): string {
  const words = rootName(fullName)
    .split(/[\s_-]+/)
    .map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, ""))
    .filter(Boolean);
  if (words.length === 0) return "";
  const first = graphemes(words[0]);
  if (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(first[0])) return first[0];
  const code = words.length > 1 ? graphemes(words[0])[0] + graphemes(words[1])[0] : first.slice(0, 2).join("");
  return code.toLocaleUpperCase();
}
