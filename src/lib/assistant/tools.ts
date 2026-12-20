/**
 * The Assistant's tools (docs/stack.md "How the Assistant works", ADR 0006):
 * read tools, and write tools that change data directly and record each change
 * for Undo, delete included (ADR 0007). The User ID always comes from the session,
 * never from the model. Every input is checked with zod before it runs: tool
 * input streams eagerly, so the API doesn't validate it for us.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Db } from "@/db";
import { NOTE_TYPES } from "@/lib/core";
import {
  assistantCreateNotes,
  assistantDeckTree,
  assistantDelete,
  assistantEditNotes,
  assistantGetNotes,
  assistantMoveNotes,
  assistantRenameDeck,
  assistantRenameTag,
  assistantSearchNotes,
  assistantTagNotes,
} from "@/lib/data/assistant";

const FIELD_NAMES = [
  "front",
  "back",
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
  "add_production",
] as const;

const MAX_ITEMS = 200;

// ── JSON Schemas the model sees ───────────────────────────────────────────
const fieldsSchema = {
  type: "object",
  description:
    'The Note\'s fields. basic / basic_reversed: front, back. vocabulary: word, part_of_speech, pronunciation, past_tense, past_participle, meaning_th, meaning, example, collocations, mnemonic, and add_production (left out, a new Note follows its Deck\'s Options; "y" adds the Production Card, "n" leaves it out). Leave out fields you have nothing for.',
  properties: Object.fromEntries(FIELD_NAMES.map((name) => [name, { type: "string" }])),
  additionalProperties: false,
} as const;

const uuidList = (description: string) => ({ type: "array", items: { type: "string" }, description });

type Tool = Anthropic.Beta.BetaTool;

const tool = (name: string, description: string, input_schema: Tool["input_schema"]): Tool => ({
  name,
  description,
  input_schema,
  // Large inputs (200 Notes) stream as they are written instead of arriving in one burst.
  eager_input_streaming: true,
});

export const TOOLS: Tool[] = [
  tool("get_deck_tree", "List every Deck and Subdeck by full name with how many Notes it holds and today's New / Due counts and Leeches.", {
    type: "object",
    properties: {},
    additionalProperties: false,
  }),
  tool(
    "search_notes",
    "Find the User's Notes. All filters are optional and combine. Returns note IDs, Deck, Note Type, plain-text fields (cut to 200 characters), Tags, lapses and whether it is a Leech, plus the total count. Page with offset.",
    {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to look for in any field, ignoring case." },
        deck: { type: "string", description: "Full Deck name; includes its Subdecks." },
        tag: { type: "string" },
        note_type: { type: "string", enum: [...NOTE_TYPES] },
        leech_only: { type: "boolean" },
        limit: { type: "integer", description: "Default 50, at most 200." },
        offset: { type: "integer" },
      },
      additionalProperties: false,
    }
  ),
  tool("get_notes", "Read Notes in full (fields as HTML, Deck, Tags, Note Type) by ID, up to 200.", {
    type: "object",
    properties: { note_ids: uuidList("Note IDs from search_notes.") },
    required: ["note_ids"],
    additionalProperties: false,
  }),
  tool(
    "create_notes",
    "Add new Notes, up to 200 per call. Each goes into the Deck named by its full path; missing Decks are created. Returns the new Note IDs and any that failed with a reason.",
    {
      type: "object",
      properties: {
        notes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              deck: { type: "string", description: 'Full Deck name, e.g. "English::Adjectives".' },
              note_type: { type: "string", enum: [...NOTE_TYPES] },
              fields: fieldsSchema,
              tags: { type: "array", items: { type: "string" } },
            },
            required: ["deck", "note_type", "fields"],
            additionalProperties: false,
          },
        },
      },
      required: ["notes"],
      additionalProperties: false,
    }
  ),
  tool(
    "edit_notes",
    "Change fields of existing Notes, up to 200 per call. Only the fields you give change; the others stay. Cards keep their schedules. You can tick add_production but not untick it.",
    {
      type: "object",
      properties: {
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: { note_id: { type: "string" }, fields: fieldsSchema },
            required: ["note_id", "fields"],
            additionalProperties: false,
          },
        },
      },
      required: ["edits"],
      additionalProperties: false,
    }
  ),
  tool("move_notes", "Move Notes (with their Cards) into another Deck, created if missing. Up to 200 per call.", {
    type: "object",
    properties: { note_ids: uuidList("Notes to move."), deck: { type: "string", description: "Full Deck name." } },
    required: ["note_ids", "deck"],
    additionalProperties: false,
  }),
  tool("tag_notes", "Add and/or remove Tags on Notes. Up to 200 Notes per call. Tags have no spaces.", {
    type: "object",
    properties: {
      note_ids: uuidList("Notes to tag."),
      add: { type: "array", items: { type: "string" } },
      remove: { type: "array", items: { type: "string" } },
    },
    required: ["note_ids"],
    additionalProperties: false,
  }),
  tool(
    "rename_deck",
    'Rename a Deck or move it under another parent by giving its new full name ("Japanese::N5" → "Japanese::JLPT::N5"). Its Subdecks and Notes go with it.',
    {
      type: "object",
      properties: {
        deck: { type: "string", description: "Current full name." },
        to: { type: "string", description: "New full name." },
      },
      required: ["deck", "to"],
      additionalProperties: false,
    }
  ),
  tool("rename_tag", "Rename a Tag on every Note that has it. Renaming onto an existing Tag merges the two.", {
    type: "object",
    properties: { from: { type: "string" }, to: { type: "string" } },
    required: ["from", "to"],
    additionalProperties: false,
  }),
  tool(
    "delete",
    "Delete Notes (with all their Cards) or Tags. They go at once, and the User's Undo for this request brings them back with their study history. A whole Deck (its Subdecks and Notes go with it), anything in a Chat that has had a PDF or photo attached, and Notes past the first 200 in one request are not deleted but wait for the User's OK under your reply: those items come back with asked: true.",
    {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["note", "deck", "tag"] },
              target: { type: "string", description: "Note ID, full Deck name, or Tag name." },
              reason: { type: "string", description: "For a Deck, one short line the User sees when asked." },
            },
            required: ["kind", "target"],
            additionalProperties: false,
          },
        },
      },
      required: ["items"],
      additionalProperties: false,
    }
  ),
];

// ── Input validation ──────────────────────────────────────────────────────
// Strict objects: an unknown key comes back to the model as an error instead of being dropped quietly.
const fields = z.partialRecord(z.enum(FIELD_NAMES), z.string().max(20_000));
const ids = z.array(z.uuid()).min(1).max(MAX_ITEMS);
const name = z.string().trim().min(1).max(300);

const INPUTS = {
  get_deck_tree: z.strictObject({}),
  search_notes: z.strictObject({
    query: z.string().max(200).optional(),
    deck: z.string().max(300).optional(),
    tag: z.string().max(100).optional(),
    note_type: z.enum(NOTE_TYPES).optional(),
    leech_only: z.boolean().optional(),
    limit: z.number().int().min(1).max(MAX_ITEMS).optional(),
    offset: z.number().int().min(0).optional(),
  }),
  get_notes: z.strictObject({ note_ids: ids }),
  create_notes: z.strictObject({
    notes: z
      .array(
        z.strictObject({
          deck: name,
          note_type: z.enum(NOTE_TYPES),
          fields,
          tags: z.array(z.string().max(100)).max(20).optional(),
        })
      )
      .min(1)
      .max(MAX_ITEMS),
  }),
  edit_notes: z.strictObject({ edits: z.array(z.strictObject({ note_id: z.uuid(), fields })).min(1).max(MAX_ITEMS) }),
  move_notes: z.strictObject({ note_ids: ids, deck: name }),
  tag_notes: z.strictObject({
    note_ids: ids,
    add: z.array(z.string().max(100)).max(20).optional(),
    remove: z.array(z.string().max(100)).max(20).optional(),
  }),
  rename_deck: z.strictObject({ deck: name, to: name }),
  rename_tag: z.strictObject({ from: name, to: name }),
  delete: z.strictObject({
    items: z
      .array(z.strictObject({ kind: z.enum(["note", "deck", "tag"]), target: name, reason: z.string().max(300).optional() }))
      .min(1)
      .max(MAX_ITEMS),
  }),
} as const;

export type ToolName = keyof typeof INPUTS;
export const isToolName = (value: string): value is ToolName => value in INPUTS;

/** Write tools change data; the UI refreshes the changes board after them. */
export const WRITE_TOOLS = new Set<ToolName>([
  "create_notes",
  "edit_notes",
  "move_notes",
  "tag_notes",
  "rename_deck",
  "rename_tag",
  "delete",
]);

export type ToolContext = { db: Db; userId: string; timeZone: string; turnId: string; now: Date };

export type ToolOutcome = { content: string; isError: boolean };

const json = (value: unknown): ToolOutcome => ({ content: JSON.stringify(value), isError: false });
const error = (message: string): ToolOutcome => ({ content: JSON.stringify({ error: message }), isError: true });

/**
 * Runs one tool call. Bad input comes back as an error result the model can
 * correct; a near-miss name in another letter case is accepted.
 */
export async function runTool(rawName: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  // Chats from before ADR 0007 called it suggest_delete.
  if (rawName === "suggest_delete") rawName = "delete";
  const name = isToolName(rawName) ? rawName : (Object.keys(INPUTS) as ToolName[]).find((n) => n === rawName.toLowerCase());
  if (!name) return error(`Unknown tool "${rawName}". Use one of: ${Object.keys(INPUTS).join(", ")}.`);

  const parsed = INPUTS[name].safeParse(input);
  if (!parsed.success) {
    return error(`Invalid input for ${name}: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`);
  }

  const { db, userId, timeZone, turnId, now } = ctx;
  switch (name) {
    case "get_deck_tree":
      return json(await assistantDeckTree(db, { userId, timeZone, now }));
    case "search_notes": {
      const p = INPUTS.search_notes.parse(input);
      return json(
        await assistantSearchNotes(db, {
          userId,
          query: p.query,
          deck: p.deck,
          tag: p.tag,
          noteType: p.note_type,
          leechOnly: p.leech_only,
          limit: p.limit,
          offset: p.offset,
        })
      );
    }
    case "get_notes":
      return json(await assistantGetNotes(db, { userId, ids: INPUTS.get_notes.parse(input).note_ids }));
    case "create_notes":
      return json(
        await assistantCreateNotes(db, {
          userId,
          turnId,
          now,
          notes: INPUTS.create_notes.parse(input).notes.map((n) => ({
            deck: n.deck,
            noteType: n.note_type,
            fields: n.fields,
            tags: n.tags,
          })),
        })
      );
    case "edit_notes":
      return json(
        await assistantEditNotes(db, {
          userId,
          turnId,
          now,
          edits: INPUTS.edit_notes.parse(input).edits.map((e) => ({ noteId: e.note_id, fields: e.fields })),
        })
      );
    case "move_notes": {
      const p = INPUTS.move_notes.parse(input);
      return json(await assistantMoveNotes(db, { userId, turnId, now, noteIds: p.note_ids, deck: p.deck }));
    }
    case "tag_notes": {
      const p = INPUTS.tag_notes.parse(input);
      return json(
        await assistantTagNotes(db, { userId, turnId, now, noteIds: p.note_ids, add: p.add ?? [], remove: p.remove ?? [] })
      );
    }
    case "rename_deck": {
      const p = INPUTS.rename_deck.parse(input);
      return json(await assistantRenameDeck(db, { userId, turnId, now, deck: p.deck, to: p.to }));
    }
    case "rename_tag": {
      const p = INPUTS.rename_tag.parse(input);
      return json(await assistantRenameTag(db, { userId, turnId, now, from: p.from, to: p.to }));
    }
    case "delete": {
      const result = await assistantDelete(db, { userId, turnId, now, items: INPUTS.delete.parse(input).items });
      return json(
        result.ok.some((x) => x.asked)
          ? { ...result, note: "Items with asked: true are not deleted yet: they wait for the User's OK under your reply." }
          : result
      );
    }
  }
}

/** A few words for the UI while a tool runs ("Adding 20 Notes…"). */
export function toolActivity(name: string, input: unknown): { tool: ToolName | "unknown"; count: number } {
  if (!isToolName(name)) return { tool: "unknown", count: 0 };
  const value = (input ?? {}) as Record<string, unknown>;
  const count =
    (Array.isArray(value.notes) && value.notes.length) ||
    (Array.isArray(value.edits) && value.edits.length) ||
    (Array.isArray(value.note_ids) && value.note_ids.length) ||
    (Array.isArray(value.items) && value.items.length) ||
    0;
  return { tool: name, count };
}
