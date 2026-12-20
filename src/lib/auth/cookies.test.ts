import { describe, expect, it } from "vitest";
import { isSessionCookie, safeReturnPath } from "./cookies";

describe("safeReturnPath", () => {
  it("keeps our own paths, with their query", () => {
    expect(safeReturnPath("/share/abcdefghijklmnopqrstuvwx")).toBe("/share/abcdefghijklmnopqrstuvwx");
    expect(safeReturnPath("/decks/0b8e0d52-6f7c-4d0e-9a35-0f5f3f1b9c11/study")).toBe("/decks/0b8e0d52-6f7c-4d0e-9a35-0f5f3f1b9c11/study");
    expect(safeReturnPath("/browse?q=deck%3AEnglish")).toBe("/browse?q=deck%3AEnglish");
    expect(safeReturnPath("/demo/browse", "/demo")).toBe("/demo/browse");
    expect(safeReturnPath("/")).toBe("/");
  });

  it("refuses dot segments, and returns the path as parsed", () => {
    expect(safeReturnPath("/share/../admin")).toBe("/decks");
    expect(safeReturnPath("/notes/a.b")).toBe("/notes/a.b");
    expect(safeReturnPath("/browse?q=../x")).toBe("/browse?q=../x");
    expect(safeReturnPath("/browse?q=ภาษา")).toBe("/browse?q=%E0%B8%A0%E0%B8%B2%E0%B8%A9%E0%B8%B2");
  });

  it("refuses anything that could leave the site", () => {
    const outside = [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/a\\b",
      "/\t/evil.example",
      "/\n/evil.example",
      "javascript:alert(1)",
      // Dot segments that a parser turns into "//evil.example".
      "/..//evil.example",
      "/a/..//evil.example",
      "/.//evil.example",
      "/%2e%2e//evil.example",
      "/%2E//evil.example",
      "evil",
      "",
    ];
    for (const value of outside) expect(safeReturnPath(value)).toBe("/decks");
    expect(safeReturnPath(["/a", "/b"])).toBe("/decks");
    expect(safeReturnPath(undefined, "/demo")).toBe("/demo");
    expect(safeReturnPath("/" + "a".repeat(2001))).toBe("/decks");
  });

  it("never lands on the sign-in pages or the API", () => {
    for (const value of ["/sign-in", "/sign-in?next=/decks", "/sign-out", "/auth/callback", "/api/assistant"]) {
      expect(safeReturnPath(value, "")).toBe("");
    }
    expect(safeReturnPath("/sign-inside")).toBe("/sign-inside");
  });
});

describe("isSessionCookie", () => {
  it("matches the Supabase session cookie and its chunks", () => {
    expect(isSessionCookie("sb-abcdefgh-auth-token")).toBe(true);
    expect(isSessionCookie("sb-abcdefgh-auth-token.0")).toBe(true);
    expect(isSessionCookie("sb-abcdefgh-auth-token.12")).toBe(true);
  });

  it("ignores the PKCE verifier and the app's own cookies", () => {
    expect(isSessionCookie("sb-abcdefgh-auth-token-code-verifier")).toBe(false);
    expect(isSessionCookie("kj-lang")).toBe(false);
    expect(isSessionCookie("kj-invite")).toBe(false);
  });
});
