import { describe, expect, it } from "vitest";
import {
  buildDeckTree,
  buildFullNames,
  compareDeckNames,
  deckAndSubdeckIds,
  DeckNameError,
  DeckTreeError,
  isValidDeckName,
  joinDeckName,
  normalizeDeckNamePart,
  parseDeckName,
  rollUpDeckCounts,
  type DeckCounts,
  type DeckRecord,
  type DeckTreeNode,
} from "./deck-names";

const decks: DeckRecord[] = [
  { id: "verbs", parentId: "n5", name: "Verbs" },
  { id: "jp", parentId: null, name: "Japanese" },
  { id: "n5", parentId: "jp", name: "N5" },
  { id: "n4", parentId: "jp", name: "N4" },
  { id: "thai", parentId: null, name: "ภาษาไทย" },
  { id: "nouns", parentId: "n5", name: "nouns" },
];

describe("parseDeckName / joinDeckName", () => {
  it("splits on :: and trims each part", () => {
    expect(parseDeckName("Japanese::N5::Verbs")).toEqual(["Japanese", "N5", "Verbs"]);
    expect(parseDeckName("  Japanese ::  N5 :: Verbs ")).toEqual(["Japanese", "N5", "Verbs"]);
  });

  it("keeps Thai names and single colons", () => {
    expect(parseDeckName("ภาษาไทย::คำศัพท์")).toEqual(["ภาษาไทย", "คำศัพท์"]);
    expect(parseDeckName("Time: 10:30")).toEqual(["Time: 10:30"]);
  });

  it("rejects empty parts and blank names", () => {
    for (const bad of ["", "   ", "A::", "::A", "A::::B", "A::  ::B"]) {
      expect(() => parseDeckName(bad), bad).toThrow(DeckNameError);
      expect(isValidDeckName(bad), bad).toBe(false);
    }
    expect(isValidDeckName("A::B")).toBe(true);
  });

  it("joins parts back into a full name", () => {
    expect(joinDeckName(["Japanese", " N5 ", "Verbs"])).toBe("Japanese::N5::Verbs");
    expect(() => joinDeckName([])).toThrow(DeckNameError);
    expect(() => joinDeckName(["A", "B::C"])).toThrow(DeckNameError);
  });

  it("normalizeDeckNamePart rejects a part containing ::", () => {
    expect(normalizeDeckNamePart("  N5 ")).toBe("N5");
    expect(() => normalizeDeckNamePart("A::B")).toThrow(DeckNameError);
  });
});

describe("buildFullNames", () => {
  it("builds A::B::C from the parents", () => {
    const names = buildFullNames(decks);
    expect(names.get("verbs")).toBe("Japanese::N5::Verbs");
    expect(names.get("n5")).toBe("Japanese::N5");
    expect(names.get("thai")).toBe("ภาษาไทย");
  });

  it("throws on a missing parent or a cycle", () => {
    expect(() => buildFullNames([{ id: "a", parentId: "gone", name: "A" }])).toThrow(DeckTreeError);
    expect(() =>
      buildFullNames([
        { id: "a", parentId: "b", name: "A" },
        { id: "b", parentId: "a", name: "B" },
      ]),
    ).toThrow(DeckTreeError);
  });
});

describe("buildDeckTree", () => {
  const flatten = (nodes: DeckTreeNode[]): string[] =>
    nodes.flatMap((n) => [`${"  ".repeat(n.depth)}${n.fullName}`, ...flatten(n.children)]);

  it("nests Subdecks and sorts each level", () => {
    // The Thai collation puts Thai script before Latin.
    expect(flatten(buildDeckTree(decks))).toEqual([
      "ภาษาไทย",
      "Japanese",
      "  Japanese::N4",
      "  Japanese::N5",
      "    Japanese::N5::nouns",
      "    Japanese::N5::Verbs",
    ]);
  });

  it("gives the same tree whatever the input order", () => {
    expect(flatten(buildDeckTree([...decks].reverse()))).toEqual(flatten(buildDeckTree(decks)));
  });
});

describe("compareDeckNames", () => {
  const sorted = (names: string[]) => [...names].sort(compareDeckNames);

  it("sorts numbers naturally", () => {
    expect(sorted(["Lesson 10", "Lesson 2", "Lesson 1"])).toEqual(["Lesson 1", "Lesson 2", "Lesson 10"]);
  });

  it("ignores case but stays deterministic", () => {
    expect(sorted(["beta", "Alpha", "alpha"])).toEqual(["Alpha", "alpha", "beta"]);
  });

  it("sorts Thai by consonant, skipping leading vowels", () => {
    // Code-point order would give ขนม, เสือ, ไก่.
    expect(sorted(["เสือ", "ไก่", "ขนม"])).toEqual(["ไก่", "ขนม", "เสือ"]);
  });
});

describe("deckAndSubdeckIds", () => {
  it("returns the Deck and all its Subdecks at any depth", () => {
    expect(deckAndSubdeckIds(decks, "jp").sort()).toEqual(["jp", "n4", "n5", "nouns", "verbs"]);
    expect(deckAndSubdeckIds(decks, "verbs")).toEqual(["verbs"]);
  });
});

describe("rollUpDeckCounts", () => {
  it("adds every Subdeck's counts into its parents", () => {
    const own = new Map<string, DeckCounts>([
      ["jp", { new: 1, due: 0 }],
      ["n5", { new: 2, due: 3 }],
      ["verbs", { new: 10, due: 5 }],
      ["n4", { new: 0, due: 7 }],
    ]);
    const totals = rollUpDeckCounts(decks, own);
    expect(totals.get("verbs")).toEqual({ new: 10, due: 5 });
    expect(totals.get("n5")).toEqual({ new: 12, due: 8 });
    expect(totals.get("jp")).toEqual({ new: 13, due: 15 });
    expect(totals.get("thai")).toEqual({ new: 0, due: 0 });
  });
});
