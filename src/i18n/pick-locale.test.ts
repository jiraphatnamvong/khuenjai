import { describe, expect, it } from "vitest";
import { localeFromAcceptLanguage, pickLocale } from "./pick-locale";

describe("localeFromAcceptLanguage", () => {
  it("gives Thai only when the browser ranks Thai above English", () => {
    expect(localeFromAcceptLanguage("th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7")).toBe("th");
    expect(localeFromAcceptLanguage("th")).toBe("th");
    expect(localeFromAcceptLanguage("en-US,en;q=0.9,th;q=0.8")).toBe("en");
    expect(localeFromAcceptLanguage("en-GB")).toBe("en");
  });

  it("breaks a tie in q by the order the browser lists them", () => {
    expect(localeFromAcceptLanguage("th,en")).toBe("th");
    expect(localeFromAcceptLanguage("en,th")).toBe("en");
  });

  it("reads q values, whatever their order in the header", () => {
    expect(localeFromAcceptLanguage("en;q=0.5, th;q=0.6")).toBe("th");
    expect(localeFromAcceptLanguage("TH-th;Q=0.4, en;q=0.9")).toBe("en");
  });

  it("falls back to English when Thai isn't asked for", () => {
    expect(localeFromAcceptLanguage(null)).toBe("en");
    expect(localeFromAcceptLanguage("")).toBe("en");
    expect(localeFromAcceptLanguage("*")).toBe("en");
    expect(localeFromAcceptLanguage("ja-JP,ja;q=0.9")).toBe("en");
    expect(localeFromAcceptLanguage("th;q=0, en;q=0.1")).toBe("en");
    expect(localeFromAcceptLanguage("th;q=abc")).toBe("en");
  });
});

describe("pickLocale", () => {
  it("prefers an explicit locale, then the cookie, then the saved setting, then the browser", () => {
    expect(pickLocale({ requested: "en", cookie: "th", saved: "th", acceptLanguage: "th" })).toBe("en");
    expect(pickLocale({ cookie: "en", saved: "th", acceptLanguage: "th" })).toBe("en");
    expect(pickLocale({ saved: "th", acceptLanguage: "en-US" })).toBe("th");
    expect(pickLocale({ saved: null, acceptLanguage: "en-US" })).toBe("en");
    expect(pickLocale({ saved: null, acceptLanguage: "th-TH" })).toBe("th");
  });

  it("ignores values that aren't a language the app has", () => {
    expect(pickLocale({ requested: "fr", cookie: "xx", acceptLanguage: "th" })).toBe("th");
  });
});
