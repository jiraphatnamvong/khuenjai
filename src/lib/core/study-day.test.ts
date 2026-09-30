import { describe, expect, it } from "vitest";
import { isValidTimeZone, isWithinDay, studyDay, usageDay } from "./study-day";

const at = (iso: string) => new Date(iso);
const iso = (d: Date) => d.toISOString();

describe("studyDay (Anki: a new study day starts at 04:00 local time)", () => {
  it("03:59 in Bangkok still belongs to the previous study day", () => {
    const day = studyDay(at("2026-09-30T03:59:00+07:00"), "Asia/Bangkok");
    expect(day.key).toBe("2026-09-29");
    expect(iso(day.start)).toBe("2026-09-28T21:00:00.000Z");
    expect(iso(day.end)).toBe("2026-09-29T21:00:00.000Z");
  });

  it("04:00 in Bangkok starts the new study day", () => {
    const day = studyDay(at("2026-09-30T04:00:00+07:00"), "Asia/Bangkok");
    expect(day.key).toBe("2026-09-30");
    expect(iso(day.start)).toBe("2026-09-29T21:00:00.000Z");
    expect(iso(day.end)).toBe("2026-09-30T21:00:00.000Z");
  });

  it("defaults to Asia/Bangkok", () => {
    expect(studyDay(at("2026-09-29T21:00:00Z")).key).toBe("2026-09-30");
  });

  it("does not depend on the server's UTC date", () => {
    // 2026-09-30 22:00 UTC is already 05:00 on 1 October in Bangkok.
    expect(studyDay(at("2026-09-30T22:00:00Z"), "Asia/Bangkok").key).toBe("2026-10-01");
  });

  it("works in a zone behind UTC (Honolulu, UTC-10)", () => {
    const evening = studyDay(at("2026-10-01T05:00:00Z"), "Pacific/Honolulu"); // 30 Sep 19:00 local
    expect(evening.key).toBe("2026-09-30");
    expect(iso(evening.start)).toBe("2026-09-30T14:00:00.000Z");
    expect(iso(evening.end)).toBe("2026-10-01T14:00:00.000Z");

    const earlyMorning = studyDay(at("2026-10-01T13:59:00Z"), "Pacific/Honolulu"); // 1 Oct 03:59 local
    expect(earlyMorning.key).toBe("2026-09-30");
  });

  it("handles the spring-forward DST change in New York (a 23-hour study day)", () => {
    // Clocks jump from 02:00 EST to 03:00 EDT on 2026-03-08.
    const before = studyDay(at("2026-03-08T07:30:00Z"), "America/New_York"); // 03:30 EDT
    expect(before.key).toBe("2026-03-07");
    expect(iso(before.start)).toBe("2026-03-07T09:00:00.000Z"); // 04:00 EST
    expect(iso(before.end)).toBe("2026-03-08T08:00:00.000Z"); // 04:00 EDT
    expect(before.end.getTime() - before.start.getTime()).toBe(23 * 3600_000);

    const after = studyDay(at("2026-03-08T08:00:00Z"), "America/New_York"); // 04:00 EDT
    expect(after.key).toBe("2026-03-08");
    expect(iso(after.start)).toBe("2026-03-08T08:00:00.000Z");
  });

  it("handles the fall-back DST change in New York (a 25-hour study day)", () => {
    // Clocks go back from 02:00 EDT to 01:00 EST on 2026-11-01.
    const day = studyDay(at("2026-11-01T06:30:00Z"), "America/New_York"); // 01:30 EST
    expect(day.key).toBe("2026-10-31");
    expect(iso(day.start)).toBe("2026-10-31T08:00:00.000Z"); // 04:00 EDT
    expect(iso(day.end)).toBe("2026-11-01T09:00:00.000Z"); // 04:00 EST
    expect(day.end.getTime() - day.start.getTime()).toBe(25 * 3600_000);
  });

  it("consecutive study days touch with no gap or overlap", () => {
    const day = studyDay(at("2026-03-08T12:00:00Z"), "America/New_York");
    const next = studyDay(day.end, "America/New_York");
    const previous = studyDay(new Date(day.start.getTime() - 1), "America/New_York");
    expect(next.start.getTime()).toBe(day.end.getTime());
    expect(previous.end.getTime()).toBe(day.start.getTime());
  });
});

describe("usageDay (the Usage Limit resets at local midnight)", () => {
  it("23:59 and 00:00 in Bangkok are different usage days", () => {
    const late = usageDay(at("2026-09-30T23:59:00+07:00"), "Asia/Bangkok");
    expect(late.key).toBe("2026-09-30");
    expect(iso(late.start)).toBe("2026-09-29T17:00:00.000Z");
    expect(iso(late.end)).toBe("2026-09-30T17:00:00.000Z");

    expect(usageDay(at("2026-10-01T00:00:00+07:00"), "Asia/Bangkok").key).toBe("2026-10-01");
  });

  it("02:00 in Bangkok is a new usage day but still yesterday's study day", () => {
    const now = at("2026-10-01T02:00:00+07:00");
    expect(usageDay(now, "Asia/Bangkok").key).toBe("2026-10-01");
    expect(studyDay(now, "Asia/Bangkok").key).toBe("2026-09-30");
  });

  it("works in a zone behind UTC", () => {
    const day = usageDay(at("2026-10-01T09:59:00Z"), "Pacific/Honolulu"); // 30 Sep 23:59 local
    expect(day.key).toBe("2026-09-30");
    expect(iso(day.start)).toBe("2026-09-30T10:00:00.000Z");
  });

  it("handles DST in New York (a 23-hour usage day)", () => {
    const day = usageDay(at("2026-03-08T12:00:00Z"), "America/New_York");
    expect(day.key).toBe("2026-03-08");
    expect(iso(day.start)).toBe("2026-03-08T05:00:00.000Z"); // 00:00 EST
    expect(iso(day.end)).toBe("2026-03-09T04:00:00.000Z"); // 00:00 EDT
  });

  it("starts the day right after the gap when a zone skips midnight (Beirut)", () => {
    // Beirut springs forward from 00:00 (+02) to 01:00 (+03) on 2026-03-29.
    const day = usageDay(at("2026-03-29T01:30:00+03:00"), "Asia/Beirut");
    expect(day.key).toBe("2026-03-29");
    expect(iso(day.start)).toBe("2026-03-28T22:00:00.000Z"); // 01:00 +03, first instant of the day
    const previous = usageDay(at("2026-03-28T12:00:00Z"), "Asia/Beirut");
    expect(previous.end.getTime()).toBe(day.start.getTime());
  });
});

describe("helpers", () => {
  it("isWithinDay treats start as inclusive and end as exclusive", () => {
    const day = studyDay(at("2026-09-30T12:00:00+07:00"), "Asia/Bangkok");
    expect(isWithinDay(day.start, day)).toBe(true);
    expect(isWithinDay(day.end, day)).toBe(false);
  });

  it("isValidTimeZone accepts IANA names and rejects junk", () => {
    expect(isValidTimeZone("Asia/Bangkok")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
  });

  it("throws on an unknown time zone instead of guessing", () => {
    expect(() => studyDay(at("2026-09-30T00:00:00Z"), "Mars/Olympus")).toThrow(RangeError);
  });
});
