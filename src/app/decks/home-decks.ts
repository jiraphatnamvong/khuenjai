import type { DeckTreeNode } from "@/lib/core";
import type { DeckWithCounts } from "@/lib/data/decks";
import type { HomeDeck, HomeStation } from "./types";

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
