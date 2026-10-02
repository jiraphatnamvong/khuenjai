/**
 * The Browse search box, speaking a small part of Anki's search syntax:
 * plain words match any field; `deck:English::B2` (with its Subdecks),
 * `tag:verb` (with its child Tags), `is:new`, `is:due` and `is:suspended`
 * filter; "quotes" keep spaces together; a leading `-` negates a term.
 * All terms must match, as in Anki.
 */

/** Rows per Browse page, and the most Notes one Browse action may change at once. */
export const BROWSE_PAGE_SIZE = 100;
export const MAX_BULK_NOTES = 1000;

export const BROWSE_SORTS = ["added", "word", "due"] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

export const IS_FILTERS = ["new", "due", "suspended"] as const;
export type IsFilter = (typeof IS_FILTERS)[number];

export type SearchTerm =
  | { kind: "text"; value: string; negate: boolean }
  | { kind: "deck"; value: string; negate: boolean }
  | { kind: "tag"; value: string; negate: boolean }
  | { kind: "is"; value: IsFilter; negate: boolean };

/** Splits the search into tokens: whitespace separates, "quotes" (with \" inside) keep spaces. */
function tokenize(query: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quoted = false;
  let started = false;
  for (let i = 0; i < query.length; i++) {
    const c = query[i];
    if (quoted && c === "\\" && query[i + 1] === '"') {
      current += '"';
      i++;
    } else if (c === '"') {
      quoted = !quoted;
      started = true;
    } else if (!quoted && /\s/.test(c)) {
      if (started) tokens.push(current);
      current = "";
      started = false;
    } else {
      current += c;
      started = true;
    }
  }
  if (started) tokens.push(current);
  return tokens;
}

export function parseBrowseSearch(query: string): SearchTerm[] {
  const terms: SearchTerm[] = [];
  for (const token of tokenize(query.normalize("NFC"))) {
    let rest = token;
    const negate = rest.length > 1 && rest.startsWith("-");
    if (negate) rest = rest.slice(1);
    const colon = rest.indexOf(":");
    const key = colon > 0 ? rest.slice(0, colon).toLowerCase() : "";
    const value = colon > 0 ? rest.slice(colon + 1).trim() : "";

    if ((key === "deck" || key === "tag") && value !== "") {
      terms.push({ kind: key, value, negate });
    } else if (key === "is" && (IS_FILTERS as readonly string[]).includes(value.toLowerCase())) {
      terms.push({ kind: "is", value: value.toLowerCase() as IsFilter, negate });
    } else if (rest.trim() !== "") {
      terms.push({ kind: "text", value: rest.trim(), negate });
    }
  }
  return terms;
}

/** One term as typed in the search box, quoted when it holds spaces or quotes. */
export function formatTerm(kind: "deck" | "tag" | "is", value: string): string {
  return /[\s"]/.test(value) ? `${kind}:"${value.replace(/"/g, '\\"')}"` : `${kind}:${value}`;
}

const sameTerm = (a: SearchTerm, b: SearchTerm) =>
  a.kind === b.kind && a.negate === b.negate && a.value.toLocaleLowerCase() === b.value.toLocaleLowerCase();

/** Whether the search already holds this term (e.g. `is:due`). */
export function hasTerm(query: string, term: string): boolean {
  const [wanted] = parseBrowseSearch(term);
  return wanted !== undefined && parseBrowseSearch(query).some((t) => sameTerm(t, wanted));
}

/**
 * Adds the term to the search, or takes it out when it is already there.
 * Rebuilds the search from its terms, so spacing and quoting come out tidy.
 */
export function toggleTerm(query: string, term: string): string {
  const [wanted] = parseBrowseSearch(term);
  if (!wanted) return query;
  const terms = parseBrowseSearch(query);
  const kept = terms.filter((t) => !sameTerm(t, wanted));
  if (kept.length === terms.length) kept.push(wanted);
  return kept.map(termText).join(" ");
}

function termText(term: SearchTerm): string {
  const sign = term.negate ? "-" : "";
  if (term.kind === "text") {
    return sign + (/[\s"]/.test(term.value) ? `"${term.value.replace(/"/g, '\\"')}"` : term.value);
  }
  return sign + formatTerm(term.kind, term.value);
}
