/**
 * Leech detection, as in Anki: a Card becomes a Leech when its lapses reach
 * the threshold (8 by default), and again every half-threshold after that
 * (8, 12, 16…). Anki's default Leech action is "Tag Only": the Note gets the
 * `leech` Tag and the Card keeps being studied.
 */

export const LEECH_TAG = "leech";
export const DEFAULT_LEECH_THRESHOLD = 8;

/** True when a Card that has just reached `lapses` lapses should be flagged as a Leech. */
export function isLeechLapse(lapses: number, threshold: number = DEFAULT_LEECH_THRESHOLD): boolean {
  if (threshold <= 0 || lapses < threshold) return false;
  // Anki: "at threshold, and every half threshold after that, rounding up".
  const halfThreshold = Math.max(1, Math.ceil(threshold / 2));
  return (lapses - threshold) % halfThreshold === 0;
}

/**
 * Whether this Review made the Card a Leech. Only a Review that added a lapse
 * can: a Card sitting at 8 lapses and rated Good is not flagged again.
 */
export function reviewMadeLeech(
  lapsesBefore: number,
  lapsesAfter: number,
  threshold: number = DEFAULT_LEECH_THRESHOLD,
): boolean {
  return lapsesAfter > lapsesBefore && isLeechLapse(lapsesAfter, threshold);
}
