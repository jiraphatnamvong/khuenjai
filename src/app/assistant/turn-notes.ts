import type { ChangeGroup, TurnView } from "@/lib/data/assistant";

/** Changes to Notes show as Cards in the Cards pane and open in the Note editor. */
export const NOTE_KINDS = new Set<ChangeGroup["kind"]>(["create_note", "edit_note", "move_note", "tag_note"]);

/** Every Note a request touched (changed, or suggested for deletion), in the order it happened. */
export function turnNoteIds(turn: TurnView): string[] {
  const ids = turn.changes.filter((g) => NOTE_KINDS.has(g.kind)).flatMap((g) => g.items.map((i) => i.targetId));
  const asked = turn.suggestions.filter((x) => x.kind === "delete_note").map((x) => x.targetId);
  return [...new Set([...ids, ...asked])];
}
