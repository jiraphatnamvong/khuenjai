import { describe, expect, it } from "vitest";
import type { ChangeGroup, TurnView } from "@/lib/data/assistant";
import { newDeckPaths, paneGroups, undoableDeletes } from "./turn-notes";

const turn = (id: string, changes: [ChangeGroup["kind"], string, boolean?][], extra: Partial<TurnView> = {}): TurnView => {
  const groups: ChangeGroup[] = [];
  for (const [kind, targetId, undone = false] of changes) {
    let g = groups.find((x) => x.kind === kind);
    if (!g) groups.push((g = { kind, items: [] }));
    g.items.push({ targetId, label: targetId, undone });
  }
  return {
    id,
    status: "done",
    createdAt: new Date(0),
    undoneAt: null,
    source: null,
    userText: id,
    replyText: "",
    changes: groups,
    suggestions: [],
    canUndo: true,
    undoSkipped: [],
    ...extra,
  };
};

describe("paneGroups", () => {
  it("keeps the Chat's order and shows each Note once, under the newest request that wasn't undone", () => {
    const add = turn("t1", [
      ["create_note", "invoice"],
      ["create_note", "postpone"],
    ]);
    const del = turn("t2", [["delete_note", "invoice"]]);
    expect(paneGroups([add, del]).map((g) => [g.turn.id, g.index, g.ids])).toEqual([
      ["t1", 0, ["postpone"]],
      ["t2", 1, ["invoice"]],
    ]);

    // Once the delete is undone, the Note belongs to the request that made it again.
    const undone = { ...del, undoneAt: new Date(1) };
    expect(paneGroups([add, undone]).map((g) => g.ids)).toEqual([["invoice", "postpone"]]);
  });

  it("counts a pending delete Suggestion, not a decided one", () => {
    const add = turn("t1", [["create_note", "a"]]);
    const ask = turn("t2", [], {
      suggestions: [
        { id: "s", kind: "delete_note", targetId: "a", label: "a", reason: null, status: "pending" },
      ],
    });
    expect(paneGroups([add, ask]).map((g) => g.turn.id)).toEqual(["t2"]);
    ask.suggestions[0].status = "rejected";
    expect(paneGroups([add, ask]).map((g) => g.turn.id)).toEqual(["t1"]);
  });
});

describe("undoableDeletes", () => {
  it("counts deletes Undo can still bring back", () => {
    expect(
      undoableDeletes([
        turn("t1", [
          ["delete_note", "a"],
          ["delete_note", "b", true],
          ["delete_tag", "x"],
          ["create_note", "c"],
        ]),
        turn("t2", [["delete_note", "d"]], { undoneAt: new Date(1) }),
      ])
    ).toBe(2);
  });
});

describe("newDeckPaths", () => {
  it("names only the deepest new Decks", () => {
    expect(newDeckPaths(["English", "English::TOEIC"])).toEqual(["English::TOEIC"]);
    expect(newDeckPaths(["English", "English::TOEIC", "Japanese"])).toEqual(["English::TOEIC", "Japanese"]);
    expect(newDeckPaths(["Eng", "English"])).toEqual(["Eng", "English"]);
  });
});
