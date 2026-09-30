/**
 * The "today" module: every "which day is it" question goes through here.
 *
 * Nothing in this file reads the system clock or depends on the process time
 * zone. Callers pass `now` and the User's IANA time zone; only `Intl` is used.
 */

export const DEFAULT_TIME_ZONE = "Asia/Bangkok";

/** Anki's rule: a new study day starts at 04:00 local time ("Next day starts at"). */
export const STUDY_DAY_START_HOUR = 4;

/** The Usage Limit resets at local midnight (requirements.md). */
export const USAGE_DAY_START_HOUR = 0;

export interface DayRange {
  /** Stable key for the day in the User's time zone, e.g. "2026-09-30". */
  key: string;
  /** First instant of the day (inclusive). */
  start: Date;
  /** First instant of the next day (exclusive). */
  end: Date;
}

interface CalendarDate {
  year: number;
  month: number; // 1–12
  day: number;
}

interface WallTime extends CalendarDate {
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

function wallTimeAt(instantMs: number, timeZone: string): WallTime {
  const parts = formatterFor(timeZone).formatToParts(new Date(instantMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((p) => p.type === type);
    if (!part) throw new Error(`Intl did not return "${type}" for ${timeZone}`);
    return Number(part.value);
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

function wallTimeAsUtcMs(wall: WallTime): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
}

/** Offset of the zone from UTC at an instant, in ms (Bangkok = +7h). */
function offsetMsAt(instantMs: number, timeZone: string): number {
  const wholeSecond = Math.floor(instantMs / 1000) * 1000;
  return wallTimeAsUtcMs(wallTimeAt(wholeSecond, timeZone)) - wholeSecond;
}

function sameWallTime(a: WallTime, b: WallTime): boolean {
  return wallTimeAsUtcMs(a) === wallTimeAsUtcMs(b);
}

/**
 * The UTC instant at which a local wall-clock time happens in `timeZone`.
 * Two offset guesses cover DST changes. A wall time that happens twice
 * (clocks go back) resolves to the earlier instant; one that never happens
 * (clocks go forward, e.g. a zone that springs forward at midnight) resolves
 * to the first instant after the gap. This matches Temporal's "compatible".
 */
function wallTimeToInstant(wall: WallTime, timeZone: string): Date {
  const asUtc = wallTimeAsUtcMs(wall);
  const first = asUtc - offsetMsAt(asUtc, timeZone);
  const second = asUtc - offsetMsAt(first, timeZone);
  const matches = [first, second].filter((t) => sameWallTime(wallTimeAt(t, timeZone), wall));
  return new Date(matches.length > 0 ? Math.min(...matches) : Math.max(first, second));
}

function addDays(date: CalendarDate, days: number): CalendarDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

function dayKey(date: CalendarDate): string {
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

/** The local day that contains `now`, where each day starts at `startHour` local time. */
function dayStartingAt(now: Date, timeZone: string, startHour: number): DayRange {
  const wall = wallTimeAt(now.getTime(), timeZone);
  const date = wall.hour < startHour ? addDays(wall, -1) : { year: wall.year, month: wall.month, day: wall.day };
  const at = (d: CalendarDate) => wallTimeToInstant({ ...d, hour: startHour, minute: 0, second: 0 }, timeZone);
  return { key: dayKey(date), start: at(date), end: at(addDays(date, 1)) };
}

/**
 * The study day that contains `now`: Due Reviews and the daily new/review
 * limits use this. Like Anki, the day rolls over at 04:00 local time, so a
 * Review at 01:00 still counts toward the previous evening's day.
 */
export function studyDay(now: Date, timeZone: string = DEFAULT_TIME_ZONE): DayRange {
  return dayStartingAt(now, timeZone, STUDY_DAY_START_HOUR);
}

/** The day that the Usage Limit counts against; it resets at local midnight. */
export function usageDay(now: Date, timeZone: string = DEFAULT_TIME_ZONE): DayRange {
  return dayStartingAt(now, timeZone, USAGE_DAY_START_HOUR);
}

/** True when `instant` falls inside the day (start inclusive, end exclusive). */
export function isWithinDay(instant: Date, day: DayRange): boolean {
  const t = instant.getTime();
  return t >= day.start.getTime() && t < day.end.getTime();
}
