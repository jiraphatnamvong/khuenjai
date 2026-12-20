import { cardOrdsFor } from "@/lib/core";
import type { ChangeGroup, ChangeKind, TurnView } from "@/lib/data/assistant";
import type { NoteCard } from "@/lib/data/notes";

/** Changes to Notes show as Cards in the Cards pane. */
export const NOTE_KINDS = new Set<ChangeGroup["kind"]>(["create_note", "edit_note", "move_note", "tag_note", "delete_note"]);

export const DELETE_KINDS = new Set<ChangeKind>(["delete_note", "delete_deck", "delete_tag"]);

/** Whether a changed Note opens in the editor: it exists, so not deleted (or its delete was undone) and not an undone creation. */
export function opensNote(kind: ChangeKind, undone: boolean): boolean {
  if (kind === "delete_note") return undone;
  return NOTE_KINDS.has(kind) && !undone;
}

/** Every Note a request touched (changed, or waiting to be deleted), in the order it happened. */
export function turnNoteIds(turn: TurnView): string[] {
  const ids = turn.changes.filter((g) => NOTE_KINDS.has(g.kind)).flatMap((g) => g.items.map((i) => i.targetId));
  const asked = turn.suggestions.filter((x) => x.kind === "delete_note" && x.status === "pending").map((x) => x.targetId);
  return [...new Set([...ids, ...asked])];
}

export type PaneGroup = { turn: TurnView; index: number; ids: string[] };

/**
 * The Cards pane's groups, oldest request first like the Chat. Each Note shows
 * once, under the newest request that touched it and wasn't undone (so a Note
 * added and later deleted shows once, as deleted); a Note only undone requests
 * touched shows under the newest of those.
 */
export function paneGroups(turns: TurnView[]): PaneGroup[] {
  const all = turns.map((turn, index) => ({ turn, index, ids: turnNoteIds(turn) }));
  const owner = new Map<string, number>();
  for (const undone of [false, true]) {
    for (let i = all.length - 1; i >= 0; i--) {
      if ((all[i].turn.undoneAt !== null) !== undone) continue;
      for (const id of all[i].ids) if (!owner.has(id)) owner.set(id, i);
    }
  }
  return all.map((g) => ({ ...g, ids: g.ids.filter((id) => owner.get(id) === g.index) })).filter((g) => g.ids.length > 0);
}

/** The Cards the pane shows (Cards, not Notes: a Vocabulary Note with Production has two). */
export function paneCardCount(groups: PaneGroup[], cards: Map<string, NoteCard>): number {
  return groups
    .flatMap((g) => g.ids)
    .reduce((n, id) => {
      const card = cards.get(id);
      return card ? n + cardOrdsFor(card.noteType, card.fields).length : n;
    }, 0);
}

/** How many things the Chat deleted that its Undo could still bring back (lost if the Chat is deleted). */
export function undoableDeletes(turns: TurnView[]): number {
  return turns
    .filter((turn) => turn.undoneAt === null)
    .flatMap((turn) => turn.changes)
    .filter((g) => DELETE_KINDS.has(g.kind))
    .reduce((n, g) => n + g.items.filter((i) => !i.undone).length, 0);
}

/**
 * The Decks a request created, by their deepest path: creating
 * "English::TOEIC" also creates "English", which isn't worth its own mention.
 */
export function newDeckPaths(labels: string[]): string[] {
  return labels.filter((label) => !labels.some((other) => other.startsWith(`${label}::`)));
}
