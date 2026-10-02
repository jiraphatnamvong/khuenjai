import { describe, expect, it } from "vitest";
import { DECK_LINES, deckCode, deckLine } from "./deck-lines";

describe("deckLine", () => {
  it("gives a Subdeck its top-level Deck's line, ignoring case and spaces", () => {
    expect(deckLine("English::Adjectives")).toBe(deckLine(" english "));
    expect(DECK_LINES).toContain(deckLine("Japanese"));
  });

  it("never hands out KhuenJai's own forget-me-not line", () => {
    for (const name of ["a", "b", "English", "Japanese", "Chinese", "TOEIC", "ภาษาไทย"]) {
      expect(deckLine(name)).not.toBe("--line-kj");
    }
  });
});

describe("deckCode", () => {
  it("uses two letters of one word, or the initials of two words", () => {
    expect(deckCode("English::Adjectives")).toBe("EN");
    expect(deckCode("Phrasal verbs")).toBe("PV");
    expect(deckCode("toeic-800")).toBe("T8");
  });

  it("keeps one character for Japanese and Chinese, and whole Thai letters", () => {
    expect(deckCode("日本語")).toBe("日");
    expect(deckCode("ภาษาไทย")).toBe("ภา");
    expect(deckCode("กิน")).toBe("กิน");
  });

  it("returns an empty code for a name with no letters", () => {
    expect(deckCode("  ")).toBe("");
  });
});
