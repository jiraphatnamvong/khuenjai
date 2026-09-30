import { describe, expect, it } from "vitest";
import { isLeechLapse, LEECH_TAG, reviewMadeLeech } from "./leech";

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("isLeechLapse", () => {
  it("flags lapse 8, then every 4 lapses after (8, 12, 16, 20)", () => {
    expect(range(0, 21).filter((n) => isLeechLapse(n))).toEqual([8, 12, 16, 20]);
  });

  it("rounds the half threshold up for odd thresholds", () => {
    // threshold 5 → half is 3: 5, 8, 11
    expect(range(0, 12).filter((n) => isLeechLapse(n, 5))).toEqual([5, 8, 11]);
  });

  it("a threshold of 1 flags every lapse", () => {
    expect(range(0, 3).filter((n) => isLeechLapse(n, 1))).toEqual([1, 2, 3]);
  });

  it("a threshold of 0 turns Leech detection off", () => {
    expect(range(0, 20).some((n) => isLeechLapse(n, 0))).toBe(false);
  });
});

describe("reviewMadeLeech", () => {
  it("is true only for the Review that added the lapse", () => {
    expect(reviewMadeLeech(7, 8)).toBe(true);
    expect(reviewMadeLeech(8, 8)).toBe(false);
    expect(reviewMadeLeech(8, 9)).toBe(false);
    expect(reviewMadeLeech(11, 12)).toBe(true);
  });
});

it("uses Anki's tag name", () => {
  expect(LEECH_TAG).toBe("leech");
});
