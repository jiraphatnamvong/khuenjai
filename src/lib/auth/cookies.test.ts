import { describe, expect, it } from "vitest";
import { isSessionCookie, safeReturnPath } from "./cookies";

describe("safeReturnPath", () => {
  it("returns only to a Share Link path, else Home", () => {
    expect(safeReturnPath("/share/abcdefghijklmnopqrstuvwx")).toBe("/share/abcdefghijklmnopqrstuvwx");
    expect(safeReturnPath("//evil.example/share/abcdefghijklmnop")).toBe("/");
    expect(safeReturnPath("https://evil.example")).toBe("/");
    expect(safeReturnPath("/share/../admin")).toBe("/");
    expect(safeReturnPath(undefined)).toBe("/");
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
