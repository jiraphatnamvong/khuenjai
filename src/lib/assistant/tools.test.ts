import { beforeEach, describe, expect, it, vi } from "vitest";

// The data layer has its own tests; here only the tool layer's checks and routing matter.
vi.mock("@/lib/data/assistant", () => ({
  assistantCreateNotes: vi.fn(async () => ({ ok: [{ targetId: "n1", label: "fabulous" }], failed: [] })),
  assistantDeckTree: vi.fn(async () => []),
  assistantEditNotes: vi.fn(),
  assistantGetNotes: vi.fn(),
  assistantMoveNotes: vi.fn(async () => ({ ok: [], failed: [] })),
  assistantRenameDeck: vi.fn(),
  assistantRenameTag: vi.fn(),
  assistantSearchNotes: vi.fn(async () => ({ total: 0, notes: [] })),
  assistantTagNotes: vi.fn(),
  assistantDelete: vi.fn(async () => ({ ok: [{ targetId: "d", label: "Deck", asked: true }], failed: [] })),
}));

const data = await import("@/lib/data/assistant");
const { TOOLS, runTool, toolActivity } = await import("./tools");

const ctx = {
  db: {} as never,
  userId: "00000000-0000-4000-8000-000000000001",
  timeZone: "Asia/Bangkok",
  turnId: "00000000-0000-4000-8000-000000000002",
  now: new Date("2026-10-02T03:00:00Z"),
};

beforeEach(() => vi.clearAllMocks());

describe("tool definitions", () => {
  it("stream large inputs eagerly and close every object schema", () => {
    for (const tool of TOOLS) {
      expect(tool.eager_input_streaming).toBe(true);
      expect(tool.input_schema.additionalProperties).toBe(false);
    }
    expect(TOOLS.map((t) => t.name)).toContain("delete");
    expect(TOOLS.map((t) => t.name)).not.toContain("suggest_delete");
    expect(TOOLS.map((t) => t.name)).not.toContain("delete_notes");
  });
});

describe("runTool", () => {
  it("passes valid input through with the User and turn from the session, never from the model", async () => {
    const result = await runTool(
      "create_notes",
      {
        notes: [{ deck: "English::Adjectives", note_type: "vocabulary", fields: { word: "fabulous", meaning_th: "ยอดเยี่ยม" } }],
        user_id: "someone-else",
      },
      ctx
    );
    // An unknown top-level key is refused before anything runs.
    expect(result.isError).toBe(true);
    expect(data.assistantCreateNotes).not.toHaveBeenCalled();

    const ok = await runTool(
      "create_notes",
      { notes: [{ deck: "English::Adjectives", note_type: "vocabulary", fields: { word: "fabulous", meaning_th: "ยอดเยี่ยม" } }] },
      ctx
    );
    expect(ok.isError).toBe(false);
    expect(data.assistantCreateNotes).toHaveBeenCalledWith(
      ctx.db,
      expect.objectContaining({ userId: ctx.userId, turnId: ctx.turnId, notes: [expect.objectContaining({ noteType: "vocabulary" })] })
    );
  });

  it("returns a readable error for bad input instead of running the tool", async () => {
    const result = await runTool("move_notes", { note_ids: ["not-a-uuid"], deck: "" }, ctx);
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content).error).toMatch(/move_notes/);
    expect(data.assistantMoveNotes).not.toHaveBeenCalled();
  });

  it("refuses unknown field names and Note Types", async () => {
    const bad = await runTool(
      "create_notes",
      { notes: [{ deck: "A", note_type: "cloze", fields: { word: "x" } }] },
      ctx
    );
    expect(bad.isError).toBe(true);
    const badField = await runTool("edit_notes", { edits: [{ note_id: ctx.userId, fields: { script: "<x>" } }] }, ctx);
    expect(badField.isError).toBe(true);
  });

  it("accepts a verb's Past tense and Past participle when creating and editing Notes", async () => {
    const forms = { word: "run", meaning_th: "วิ่ง", past_tense: "ran", past_participle: "run" };
    const created = await runTool("create_notes", { notes: [{ deck: "English", note_type: "vocabulary", fields: forms }] }, ctx);
    expect(created.isError).toBe(false);
    expect(data.assistantCreateNotes).toHaveBeenCalledWith(
      ctx.db,
      expect.objectContaining({ notes: [expect.objectContaining({ fields: forms })] })
    );
    const edited = await runTool("edit_notes", { edits: [{ note_id: ctx.userId, fields: { past_tense: "ran" } }] }, ctx);
    expect(edited.isError).toBe(false);
  });

  it("accepts a tool name in the wrong letter case and names the tools for an unknown one", async () => {
    expect((await runTool("Get_Deck_Tree", {}, ctx)).isError).toBe(false);
    const unknown = await runTool("delete_everything", {}, ctx);
    expect(unknown.isError).toBe(true);
    expect(JSON.parse(unknown.content).error).toMatch(/rename_tag, delete\./);
  });

  it("runs delete, still answers to the old name suggest_delete, and tells the model what waits for the User", async () => {
    const out = await runTool("suggest_delete", { items: [{ kind: "deck", target: "Old" }] }, ctx);
    expect(data.assistantDelete).toHaveBeenCalledWith(ctx.db, {
      userId: ctx.userId,
      turnId: ctx.turnId,
      now: ctx.now,
      items: [{ kind: "deck", target: "Old" }],
    });
    expect(JSON.parse(out.content).note).toMatch(/wait for the User's OK/);
  });
});

describe("toolActivity", () => {
  it("counts the items a call works on, for the panel's progress line", () => {
    expect(toolActivity("create_notes", { notes: [{}, {}, {}] })).toEqual({ tool: "create_notes", count: 3 });
    expect(toolActivity("move_notes", { note_ids: ["a", "b"] })).toEqual({ tool: "move_notes", count: 2 });
    expect(toolActivity("nope", {})).toEqual({ tool: "unknown", count: 0 });
  });
});
