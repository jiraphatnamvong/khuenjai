import { describe, expect, it } from "vitest";
import { formatTerm, hasTerm, parseBrowseSearch, toggleTerm } from "./browse-search";

describe("parseBrowseSearch", () => {
  it("reads words, deck:, tag: and is: terms", () => {
    expect(parseBrowseSearch("fab deck:English::B2 tag:verb is:due")).toEqual([
      { kind: "text", value: "fab", negate: false },
      { kind: "deck", value: "English::B2", negate: false },
      { kind: "tag", value: "verb", negate: false },
      { kind: "is", value: "due", negate: false },
    ]);
  });

  it("keeps quoted spaces together and negates with a leading minus", () => {
    expect(parseBrowseSearch('deck:"My Deck" "ice cream" -tag:leech -is:Suspended')).toEqual([
      { kind: "deck", value: "My Deck", negate: false },
      { kind: "text", value: "ice cream", negate: false },
      { kind: "tag", value: "leech", negate: true },
      { kind: "is", value: "suspended", negate: true },
    ]);
  });

  it("treats unknown keys and empty values as plain text", () => {
    expect(parseBrowseSearch("is:buried note: 12:30")).toEqual([
      { kind: "text", value: "is:buried", negate: false },
      { kind: "text", value: "note:", negate: false },
      { kind: "text", value: "12:30", negate: false },
    ]);
    expect(parseBrowseSearch("   ")).toEqual([]);
  });

  it("reads Thai words as text", () => {
    expect(parseBrowseSearch("มหัศจรรย์")).toEqual([{ kind: "text", value: "มหัศจรรย์", negate: false }]);
  });
});

describe("toggleTerm and hasTerm", () => {
  it("adds a term, and takes it out again ignoring case", () => {
    const on = toggleTerm("fab", "is:due");
    expect(on).toBe("fab is:due");
    expect(hasTerm(on, "is:due")).toBe(true);
    expect(toggleTerm("fab IS:DUE", "is:due")).toBe("fab");
  });

  it("quotes Deck names with spaces", () => {
    const term = formatTerm("deck", "My Deck");
    expect(term).toBe('deck:"My Deck"');
    expect(toggleTerm("", term)).toBe('deck:"My Deck"');
    expect(hasTerm('x deck:"my deck"', term)).toBe(true);
  });
});
