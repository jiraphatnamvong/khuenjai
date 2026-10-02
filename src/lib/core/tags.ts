/**
 * Tag names, as in Anki: no spaces (a space separates Tags), compared without
 * regard to case, and `::` allowed for hierarchical Tags.
 */

/** One Tag name as stored: trimmed, NFC, inner spaces turned into "_". "" when nothing is left. */
export function normalizeTagName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, "_");
}

/** Clean a list of Tag names: normalized, empty ones dropped, case-insensitive duplicates removed (first one wins). */
export function normalizeTagNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const name = normalizeTagName(raw);
    const key = name.toLocaleLowerCase();
    if (name === "" || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}
