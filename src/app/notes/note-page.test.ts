import { describe, expect, it } from "vitest";
import { safeReturnTo } from "./note-page";

describe("safeReturnTo", () => {
  it("keeps our own relative paths", () => {
    expect(safeReturnTo("/browse?q=deck%3AEnglish")).toBe("/browse?q=deck%3AEnglish");
    expect(safeReturnTo("/demo/browse", "/demo")).toBe("/demo/browse");
  });

  it("refuses anything that could leave the site", () => {
    for (const from of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "evil", ""]) {
      expect(safeReturnTo(from)).toBe("/");
    }
    expect(safeReturnTo(["/a", "/b"])).toBe("/");
    expect(safeReturnTo(undefined, "/demo")).toBe("/demo");
  });
});
