/**
 * Deck names in Anki's `::` form (e.g. "Japanese::N5::Verbs") and the Deck
 * tree. The database stores one part per Deck plus `parentId`; the full name
 * is always built from the parents.
 */

export const DECK_NAME_SEPARATOR = "::";

export class DeckNameError extends Error {
  override name = "DeckNameError";
}

export class DeckTreeError extends Error {
  override name = "DeckTreeError";
}

/** The fields of a `decks` row this module needs. */
export interface DeckRecord {
  id: string;
  parentId: string | null;
  name: string;
}

export interface DeckTreeNode<T extends DeckRecord = DeckRecord> {
  deck: T;
  fullName: string;
  /** 0 for a top-level Deck, 1 for its Subdecks, and so on. */
  depth: number;
  children: DeckTreeNode<T>[];
}

export interface DeckCounts {
  new: number;
  due: number;
}

/**
 * Natural ("Lesson 2" before "Lesson 10"), case-insensitive, Thai-aware
 * (Thai leading vowels such as เ and ไ sort by the consonant after them).
 * The Thai collation also puts Thai names before Latin ones, whatever the UI language.
 */
const collator = new Intl.Collator(["th", "en"], { numeric: true, sensitivity: "base" });

/** Deterministic Deck name order: the collator first, then code points to break ties. */
export function compareDeckNames(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/**
 * One part of a Deck name, as stored in `decks.name`: trimmed and in Unicode
 * NFC (as Anki stores text). Rejects empty parts and parts containing `::`.
 */
export function normalizeDeckNamePart(part: string): string {
  const normalized = part.normalize("NFC").trim();
  if (normalized === "") {
    throw new DeckNameError("A Deck name part cannot be empty");
  }
  if (normalized.includes(DECK_NAME_SEPARATOR)) {
    throw new DeckNameError(`A Deck name part cannot contain "${DECK_NAME_SEPARATOR}"`);
  }
  return normalized;
}

/** "Japanese:: N5 ::Verbs" → ["Japanese", "N5", "Verbs"]. Throws DeckNameError on empty parts. */
export function parseDeckName(fullName: string): string[] {
  if (fullName.trim() === "") {
    throw new DeckNameError("A Deck name cannot be empty");
  }
  return fullName.split(DECK_NAME_SEPARATOR).map(normalizeDeckNamePart);
}

export function isValidDeckName(fullName: string): boolean {
  try {
    parseDeckName(fullName);
    return true;
  } catch (error) {
    if (error instanceof DeckNameError) return false;
    throw error;
  }
}

export function joinDeckName(parts: readonly string[]): string {
  if (parts.length === 0) {
    throw new DeckNameError("A Deck name needs at least one part");
  }
  return parts.map(normalizeDeckNamePart).join(DECK_NAME_SEPARATOR);
}

function indexById<T extends DeckRecord>(decks: readonly T[]): Map<string, T> {
  return new Map(decks.map((deck) => [deck.id, deck]));
}

/** The chain of Decks from the top-level Deck down to `deck`. Throws on a missing parent or a cycle. */
function ancestry<T extends DeckRecord>(deck: T, byId: ReadonlyMap<string, T>): T[] {
  const chain: T[] = [];
  const seen = new Set<string>();
  let current: T | undefined = deck;
  while (current) {
    if (seen.has(current.id)) {
      throw new DeckTreeError(`Deck ${deck.id} is inside itself (parent cycle)`);
    }
    seen.add(current.id);
    chain.unshift(current);
    if (current.parentId === null) return chain;
    const parent = byId.get(current.parentId);
    if (!parent) {
      throw new DeckTreeError(`Deck ${current.id} has a missing parent ${current.parentId}`);
    }
    current = parent;
  }
  return chain;
}

/** Deck id → full `A::B::C` name. */
export function buildFullNames(decks: readonly DeckRecord[]): Map<string, string> {
  const byId = indexById(decks);
  return new Map(
    decks.map((deck) => [deck.id, ancestry(deck, byId).map((d) => d.name).join(DECK_NAME_SEPARATOR)]),
  );
}

function sortNodes<T extends DeckRecord>(nodes: DeckTreeNode<T>[]): DeckTreeNode<T>[] {
  nodes.sort((a, b) => compareDeckNames(a.deck.name, b.deck.name) || compareDeckNames(a.deck.id, b.deck.id));
  for (const node of nodes) sortNodes(node.children);
  return nodes;
}

/** The Deck tree: top-level Decks with their Subdecks, each level sorted by name. */
export function buildDeckTree<T extends DeckRecord>(decks: readonly T[]): DeckTreeNode<T>[] {
  const byId = indexById(decks);
  const fullNames = buildFullNames(decks);
  const nodes = new Map<string, DeckTreeNode<T>>();
  for (const deck of decks) {
    const depth = ancestry(deck, byId).length - 1;
    nodes.set(deck.id, { deck, fullName: fullNames.get(deck.id) ?? deck.name, depth, children: [] });
  }
  const roots: DeckTreeNode<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.deck.parentId === null ? undefined : nodes.get(node.deck.parentId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return sortNodes(roots);
}

/** The id of `deckId` and of all its Subdecks, at any depth (studying a Deck includes them all). */
export function deckAndSubdeckIds(decks: readonly DeckRecord[], deckId: string): string[] {
  const childrenOf = new Map<string, string[]>();
  for (const deck of decks) {
    if (deck.parentId === null) continue;
    const siblings = childrenOf.get(deck.parentId) ?? [];
    siblings.push(deck.id);
    childrenOf.set(deck.parentId, siblings);
  }
  // Breadth-first; the Set guards against a corrupt parent cycle.
  const result = new Set<string>([deckId]);
  for (const id of result) {
    for (const childId of childrenOf.get(id) ?? []) result.add(childId);
  }
  return [...result];
}

/**
 * Totals per Deck where a parent's counts include all its Subdecks.
 * `ownCounts` holds the counts of Cards directly in each Deck; missing Decks count as zero.
 * These are raw totals: per-Deck daily limits are applied in study-queue.ts.
 */
export function rollUpDeckCounts(
  decks: readonly DeckRecord[],
  ownCounts: ReadonlyMap<string, DeckCounts>,
): Map<string, DeckCounts> {
  const byId = indexById(decks);
  const totals = new Map<string, DeckCounts>(decks.map((deck) => [deck.id, { new: 0, due: 0 }]));
  for (const deck of decks) {
    const own = ownCounts.get(deck.id);
    if (!own) continue;
    for (const ancestor of ancestry(deck, byId)) {
      const total = totals.get(ancestor.id);
      if (total) {
        total.new += own.new;
        total.due += own.due;
      }
    }
  }
  return totals;
}
