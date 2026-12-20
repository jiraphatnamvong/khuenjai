import type { SignLabel } from "@/lib/i18n/fill-sign";

/** What Home shows for one Deck or Subdeck. "due" is Anki's Learning and Due together. */
export type HomeStation = {
  id: string;
  name: string;
  fullName: string;
  newCount: number;
  dueCount: number;
  cardTotal: number;
};

export type HomeDeck = HomeStation & {
  dueTomorrow: number;
  /** Every Subdeck below it, depth first, as stations on its line. */
  stations: HomeStation[];
};

/** Home's stacked signs, made on the server; studyDeck keeps "{deck}" to fill in (fillSign). */
export type HomeSigns = Record<"dueToday" | "cards" | "myDecks" | "studyDeck", SignLabel>;
