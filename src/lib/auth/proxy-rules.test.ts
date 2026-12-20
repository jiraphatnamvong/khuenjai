import { describe, expect, it } from "vitest";
import { proxyRedirect } from "./proxy-rules";

const go = (pathname: string, signedIn: boolean, search = "") => proxyRedirect({ pathname, search, signedIn });

describe("proxyRedirect", () => {
  it("sends a signed-in person from the homepage to the Board, unless they asked for it", () => {
    expect(go("/", true)).toBe("/decks");
    expect(go("/", true, "?home")).toBeNull();
    expect(go("/", true, "?home=1&x=2")).toBeNull();
    expect(go("/", false)).toBeNull();
  });

  it("sends a signed-out visitor to sign in, remembering the page and its query", () => {
    expect(go("/decks", false)).toBe("/sign-in?next=%2Fdecks");
    expect(go("/decks/abc/study", false)).toBe("/sign-in?next=%2Fdecks%2Fabc%2Fstudy");
    expect(go("/browse", false, "?q=deck%3AEnglish")).toBe("/sign-in?next=%2Fbrowse%3Fq%3Ddeck%253AEnglish");
    for (const p of ["/notes/new", "/assistant", "/assistant/new", "/settings", "/admin"]) {
      expect(go(p, false)).toBe(`/sign-in?next=${encodeURIComponent(p)}`);
    }
  });

  it("lets public pages through, signed in or not", () => {
    const pub = ["/demo", "/demo/decks/x/study", "/sign-in", "/auth/callback", "/invite/t", "/share/t", "/media/a.png", "/api/assistant", "/decksx", "/browser"];
    for (const p of pub) {
      expect(go(p, false)).toBeNull();
      expect(go(p, true)).toBeNull();
    }
    expect(go("/decks", true)).toBeNull();
  });
});
