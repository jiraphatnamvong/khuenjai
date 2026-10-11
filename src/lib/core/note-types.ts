/**
 * Note Types, defined in code (not in a table): Anki's "Basic" and
 * "Basic (and reversed card)", and KhuenJai's "Vocabulary". A Note Type
 * decides which fields a Note has and which Cards it generates; each Card is
 * identified by its `ord`.
 */

export const NOTE_TYPES = ["basic", "basic_reversed", "vocabulary"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

/**
 * The fields of each Note Type, in editor order. The first field is the one
 * duplicates are checked on, as in Anki. Vocabulary's `add_production` works
 * like Anki's "Add Reverse" field: any non-empty value adds the Production Card.
 */
export const NOTE_TYPE_FIELDS = {
  basic: ["front", "back"],
  basic_reversed: ["front", "back"],
  vocabulary: [
    "word",
    "part_of_speech",
    "pronunciation",
    "past_tense",
    "past_participle",
    "meaning_th",
    "meaning",
    "example",
    "collocations",
    "mnemonic",
    "image",
    "add_production",
  ],
} as const satisfies Record<NoteType, readonly string[]>;

export type FieldName = (typeof NOTE_TYPE_FIELDS)[NoteType][number];

/** A Note's fields, as cleaned HTML, keyed by the Note Type's field names. */
export type NoteFields = Partial<Record<FieldName, string>>;

/**
 * Card ords. Basic types: 0 = Front → Back, 1 = Back → Front (the reversed
 * Card). Vocabulary: 0 = Recognition, 1 = Production.
 */
export type CardOrd = 0 | 1;

const CARD_ORDS: Record<NoteType, readonly CardOrd[]> = {
  basic: [0],
  basic_reversed: [0, 1],
  vocabulary: [0, 1],
};

/** The value stored in `add_production` when the Production Card is ticked. */
export const ADD_PRODUCTION = "y";

export function isNoteType(value: unknown): value is NoteType {
  return typeof value === "string" && (NOTE_TYPES as readonly string[]).includes(value);
}

export function fieldsOf(noteType: NoteType): readonly FieldName[] {
  return NOTE_TYPE_FIELDS[noteType];
}

/** The field duplicates are checked on: the first one, as in Anki. */
export function firstField(noteType: NoteType): FieldName {
  return NOTE_TYPE_FIELDS[noteType][0];
}

/**
 * Keeps exactly the Note Type's fields: unknown keys are dropped and missing
 * ones become "". Use before saving, so a Note never carries stray fields.
 */
export function normalizeNoteFields(noteType: NoteType, fields: NoteFields): NoteFields {
  return Object.fromEntries(fieldsOf(noteType).map((name) => [name, fields[name] ?? ""])) as NoteFields;
}

/** Plain text of a field: tags removed, entities decoded, spaces collapsed. */
export function fieldText(html: string | undefined): string {
  return (html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function hasContent(html: string | undefined): boolean {
  return fieldText(html) !== "" || /<img\b/i.test(html ?? "");
}

/** Any content counts, as Anki's "Add Reverse"; a lone <br> from an import does not. */
export function wantsProduction(fields: NoteFields): boolean {
  return hasContent(fields.add_production);
}

/**
 * The fields still missing before a Note can be saved: the first field, and
 * for Vocabulary a meaning in either language (reported as `meaning_th`).
 * Basic (and reversed card) needs the Back too, since it asks it as a question.
 */
export function missingFields(noteType: NoteType, fields: NoteFields): FieldName[] {
  const missing: FieldName[] = [];
  const need = (name: FieldName) => {
    if (!hasContent(fields[name])) missing.push(name);
  };
  switch (noteType) {
    case "basic":
      need("front");
      break;
    case "basic_reversed":
      need("front");
      need("back");
      break;
    case "vocabulary":
      need("word");
      if (!hasContent(fields.meaning_th) && !hasContent(fields.meaning)) missing.push("meaning_th");
      break;
  }
  return missing;
}

/**
 * The ords of every Card this Note generates. Basic types always generate all
 * their Siblings together. Vocabulary always makes Recognition (0) and makes
 * Production (1) only when `add_production` is set.
 */
export function cardOrdsFor(noteType: NoteType, fields: NoteFields = {}): readonly CardOrd[] {
  if (noteType === "vocabulary") return wantsProduction(fields) ? [0, 1] : [0];
  return CARD_ORDS[noteType];
}

/** Whether this Note Type can ever have a Card with this ord. */
export function generatesOrd(noteType: NoteType, ord: number): ord is CardOrd {
  return (CARD_ORDS[noteType] as readonly number[]).includes(ord);
}

/** One labelled piece of a rendered Card, as cleaned HTML. */
/**
 * One labelled piece of a Card. Besides fields: "blank" is the Production
 * blank; "sense_count" (how many Senses the word has, as a number) and
 * "other_senses" (a list of the word's other Senses) appear on a Recognition
 * Card when the word has more than one Sense; "verb_forms" is the Word,
 * Past tense and Past participle in one line ("run · ran · run").
 */
export interface CardPart {
  field: FieldName | "blank" | "sense_count" | "other_senses" | "verb_forms";
  html: string;
}

/** Another Sense of the same word: a Vocabulary Note of the User with the same Word. */
export type OtherSense = Pick<NoteFields, "meaning_th" | "meaning" | "part_of_speech" | "pronunciation">;

export interface RenderedCard {
  question: CardPart[];
  answer: CardPart[];
}

const BLANK_MIN_GRAPHEMES_FOR_HINT = 3;
const bold = () => /<(b|strong)>([\s\S]*?)<\/\1>/gi;

function graphemes(text: string): string[] {
  return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
}

/**
 * The blank shown in place of the word: its first letter as a hint when the
 * word is long enough for that not to give it away (not for 猫 or 先生),
 * followed by an empty `<span data-blank>` the Card draws as a line.
 */
export function blankFor(word: string): string {
  const letters = graphemes(word.trim());
  const hint = letters.length >= BLANK_MIN_GRAPHEMES_FOR_HINT ? escapeText(letters[0]) : "";
  return `<span data-blank="">${hint}</span>`;
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The Example with the word blanked, or null when nothing in it could be
 * blanked. Bold text is blanked first (so "ran" can stand for "run");
 * otherwise every whole-word match of the Word, ignoring case. Latin words
 * match on word boundaries; Thai, Chinese and Japanese have no spaces, so
 * they match anywhere. Only text is changed, never tags or attributes.
 */
export function blankExample(exampleHtml: string, wordHtml: string): string | null {
  const word = fieldText(wordHtml);
  if (bold().test(exampleHtml)) {
    return exampleHtml.replace(bold(), (_, _tag, inner: string) => blankFor(fieldText(inner) || word));
  }
  if (word === "") return null;

  const latin = /^[\p{Script=Latin}\p{N}\s'’&-]+$/u.test(word);
  // Stored text is HTML-escaped ("rock &amp; roll"), so search for the escaped form.
  const source = escapeRegExp(escapeText(word)).replace(/\s+/g, "\\s+");
  const pattern = latin
    ? new RegExp(`(?<![\\p{L}\\p{N}])${source}(?![\\p{L}\\p{N}])`, "giu")
    : new RegExp(source, "giu");

  let found = false;
  const blanked = exampleHtml
    .split(/(<[^>]*>)/)
    .map((piece) => {
      if (piece.startsWith("<")) return piece;
      return piece.replace(pattern, () => {
        found = true;
        return blankFor(word);
      });
    })
    .join("");
  return found ? blanked : null;
}

/** Whether the Production Card can blank the word in this Note's Example. */
export function exampleHasBlank(fields: NoteFields): boolean {
  return hasContent(fields.example) && blankExample(fields.example ?? "", fields.word ?? "") !== null;
}

/** A verb's forms in one line after the Pronunciation, when the Note has any. */
function verbForms(fields: NoteFields): CardPart[] {
  const forms = [fields.past_tense, fields.past_participle].filter(hasContent);
  if (forms.length === 0) return [];
  return [{ field: "verb_forms", html: [fields.word ?? "", ...forms].join(" · ") }];
}

function answerParts(fields: NoteFields, names: readonly (FieldName | "verb_forms")[]): CardPart[] {
  return names.flatMap((name) => (name === "verb_forms" ? verbForms(fields) : parts(fields, [name])));
}

function parts(fields: NoteFields, names: readonly FieldName[]): CardPart[] {
  return names.filter((name) => hasContent(fields[name])).map((name) => ({ field: name, html: fields[name] ?? "" }));
}

/** What each Vocabulary Card shows after its question, most important first. */
const RECOGNITION_ANSWER = ["meaning_th", "meaning", "pronunciation", "verb_forms", "collocations", "mnemonic", "image"] as const;
const PRODUCTION_ANSWER = ["word", "pronunciation", "verb_forms", "example", "collocations", "mnemonic", "image"] as const;

/**
 * The other Senses, one line each: the Thai meaning with the English one in
 * brackets, plus Part of speech and Pronunciation only where they differ
 * from this Note's (lead /liːd/ v. and lead /lɛd/ n.).
 */
function otherSensesHtml(fields: NoteFields, others: readonly OtherSense[]): string {
  const differs = (name: "part_of_speech" | "pronunciation", other: OtherSense) =>
    hasContent(other[name]) && fieldText(other[name]).toLocaleLowerCase() !== fieldText(fields[name]).toLocaleLowerCase();
  const items = others.map((o) => {
    const pos = differs("part_of_speech", o) ? `<i>${o.part_of_speech}</i> ` : "";
    const meaning = hasContent(o.meaning_th)
      ? `<span lang="th">${o.meaning_th}</span>${hasContent(o.meaning) ? ` <span data-dim="">(${o.meaning})</span>` : ""}`
      : (o.meaning ?? "");
    const pron = differs("pronunciation", o) ? ` <span data-dim="">${o.pronunciation}</span>` : "";
    return `<li>${pos}${meaning}${pron}</li>`;
  });
  return `<ul>${items.join("")}</ul>`;
}

function renderVocabulary(fields: NoteFields, ord: CardOrd, others: readonly OtherSense[]): RenderedCard {
  if (ord === 0) {
    // The Example is always in front: it shows the word in use, and says which Sense is asked.
    const several = others.length > 0;
    return {
      question: [
        ...parts(fields, ["word", "part_of_speech"]),
        ...(several ? [{ field: "sense_count", html: String(others.length + 1) } as const] : []),
        ...parts(fields, ["example"]),
      ],
      answer: [
        ...answerParts(fields, RECOGNITION_ANSWER),
        ...(several ? [{ field: "other_senses", html: otherSensesHtml(fields, others) } as const] : []),
      ],
    };
  }
  const blanked = hasContent(fields.example) ? blankExample(fields.example ?? "", fields.word ?? "") : null;
  return {
    question: [
      ...parts(fields, ["meaning_th", "meaning", "part_of_speech"]),
      blanked ? { field: "example", html: blanked } : { field: "blank", html: blankFor(fieldText(fields.word)) },
    ],
    answer: answerParts(fields, PRODUCTION_ANSWER),
  };
}

/**
 * The question and answer shown for one Card, as labelled parts so the
 * Card can style each field. The answer leaves out what the question already
 * showed; showing the question above it (Anki's `{{FrontSide}}`) is a display
 * choice for the Study Session screen. `otherSenses` are the word's other
 * Senses, for a Vocabulary Recognition Card; Production Cards don't use them,
 * since their question already names the meaning.
 */
export function renderCard(
  noteType: NoteType,
  fields: NoteFields,
  ord: number,
  otherSenses: readonly OtherSense[] = []
): RenderedCard {
  if (!generatesOrd(noteType, ord)) {
    throw new RangeError(`Note Type "${noteType}" has no Card with ord ${ord}`);
  }
  if (noteType === "vocabulary") return renderVocabulary(fields, ord, otherSenses);
  const front = { field: "front", html: fields.front ?? "" } as const;
  const back = { field: "back", html: fields.back ?? "" } as const;
  return ord === 0 ? { question: [front], answer: [back] } : { question: [back], answer: [front] };
}
