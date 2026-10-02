import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./cookies";

describe("safeReturnPath", () => {
  it("returns only to a Share Link path, else Home", () => {
    expect(safeReturnPath("/share/abcdefghijklmnopqrstuvwx")).toBe("/share/abcdefghijklmnopqrstuvwx");
    expect(safeReturnPath("//evil.example/share/abcdefghijklmnop")).toBe("/");
    expect(safeReturnPath("https://evil.example")).toBe("/");
    expect(safeReturnPath("/share/../admin")).toBe("/");
    expect(safeReturnPath(undefined)).toBe("/");
  });
});
