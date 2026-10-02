import { describe, expect, it } from "vitest";
import { normalizeTagName, normalizeTagNames } from "./tags";

describe("normalizeTagName", () => {
  it("trims and turns inner spaces into underscores, as Anki has no spaces in Tags", () => {
    expect(normalizeTagName("  phrasal verbs ")).toBe("phrasal_verbs");
    expect(normalizeTagName("JLPT::N5")).toBe("JLPT::N5");
    expect(normalizeTagName("   ")).toBe("");
  });
});

describe("normalizeTagNames", () => {
  it("drops empty names and case-insensitive duplicates, keeping the first spelling", () => {
    expect(normalizeTagNames(["Animals", "animals", "", " food ", "ANIMALS"])).toEqual(["Animals", "food"]);
  });
});
