/**
 * Note Types, defined in code (not in a table): Anki's "Basic" and
 * "Basic (and reversed card)". A Note Type decides which Cards a Note
 * generates; each Card is identified by its `ord`.
 */

export const NOTE_TYPES = ["basic", "basic_reversed"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

/** Card ords: 0 = Front → Back, 1 = Back → Front (the reversed Card). */
export type CardOrd = 0 | 1;

/** A Note's fields, as cleaned HTML. */
export interface NoteFields {
  front: string;
  back: string;
}

export interface RenderedCard {
  question: string;
  answer: string;
}

const CARD_ORDS: Record<NoteType, readonly CardOrd[]> = {
  basic: [0],
  basic_reversed: [0, 1],
};

export function isNoteType(value: unknown): value is NoteType {
  return typeof value === "string" && (NOTE_TYPES as readonly string[]).includes(value);
}

/**
 * The ords of every Card a Note of this type generates. A Note always
 * generates all its Siblings together (unlike Anki, a reversed Card is made
 * even when the Back field is empty).
 */
export function cardOrdsFor(noteType: NoteType): readonly CardOrd[] {
  return CARD_ORDS[noteType];
}

export function generatesOrd(noteType: NoteType, ord: number): ord is CardOrd {
  return (CARD_ORDS[noteType] as readonly number[]).includes(ord);
}

/**
 * The question and answer shown for one Card. The answer is the answer
 * field only; showing the question above it (Anki's `{{FrontSide}}`) is a
 * display choice for the Study Session screen.
 */
export function renderCard(noteType: NoteType, fields: NoteFields, ord: number): RenderedCard {
  if (!generatesOrd(noteType, ord)) {
    throw new RangeError(`Note Type "${noteType}" has no Card with ord ${ord}`);
  }
  return ord === 0
    ? { question: fields.front, answer: fields.back }
    : { question: fields.back, answer: fields.front };
}
