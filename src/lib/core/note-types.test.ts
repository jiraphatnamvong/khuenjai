import { describe, expect, it } from "vitest";
import { cardOrdsFor, generatesOrd, isNoteType, renderCard } from "./note-types";

const fields = { front: "cat", back: "แมว" };

describe("cardOrdsFor", () => {
  it("Basic generates one Card", () => {
    expect(cardOrdsFor("basic")).toEqual([0]);
  });

  it("Basic (and reversed card) generates two Siblings together", () => {
    expect(cardOrdsFor("basic_reversed")).toEqual([0, 1]);
  });
});

describe("renderCard", () => {
  it("ord 0 asks the Front and answers with the Back", () => {
    expect(renderCard("basic", fields, 0)).toEqual({ question: "cat", answer: "แมว" });
    expect(renderCard("basic_reversed", fields, 0)).toEqual({ question: "cat", answer: "แมว" });
  });

  it("ord 1 asks the Back and answers with the Front", () => {
    expect(renderCard("basic_reversed", fields, 1)).toEqual({ question: "แมว", answer: "cat" });
  });

  it("rejects an ord the Note Type does not generate", () => {
    expect(() => renderCard("basic", fields, 1)).toThrow(RangeError);
    expect(() => renderCard("basic_reversed", fields, 2)).toThrow(RangeError);
  });
});

describe("guards", () => {
  it("isNoteType accepts only known Note Types", () => {
    expect(isNoteType("basic")).toBe(true);
    expect(isNoteType("basic_reversed")).toBe(true);
    expect(isNoteType("cloze")).toBe(false);
    expect(isNoteType(0)).toBe(false);
  });

  it("generatesOrd", () => {
    expect(generatesOrd("basic", 0)).toBe(true);
    expect(generatesOrd("basic", 1)).toBe(false);
    expect(generatesOrd("basic_reversed", 1)).toBe(true);
  });
});
