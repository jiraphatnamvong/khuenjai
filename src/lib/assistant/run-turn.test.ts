import type Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db";
import { assistantUsage, chatMessages, chats, chatTurns, notes, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import type { CurrentUser } from "@/lib/auth/session";
import { MAX_STEPS } from "./config";
import { MalformedOutputError, ModelLimitError, type AssistantModel } from "./model";
import { runTurn, type AssistantEvent } from "./run-turn";

const ploy = "00000000-0000-4000-8000-000000000001";
let db: Db;
let user: CurrentUser;

beforeEach(async () => {
  ({ db } = await createTestDb());
  [user] = await db.insert(users).values({ id: ploy, email: "ploy@example.com" }).returning();
});

type Step = AssistantModel["step"];

/** A model message as the API would return it. */
function reply(content: unknown[], stop_reason: Anthropic.Beta.BetaStopReason = "end_turn"): Anthropic.Beta.BetaMessage {
  return {
    id: "msg_fake",
    type: "message",
    role: "assistant",
    model: "fake-model",
    content,
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 50, cache_creation_input_tokens: 10 },
  } as unknown as Anthropic.Beta.BetaMessage;
}

const createCall = (id: string) => ({
  type: "tool_use",
  id,
  name: "create_notes",
  input: { notes: [{ deck: "English", note_type: "basic", fields: { front: "hello", back: "สวัสดี" } }] },
});

function fakeModel(steps: Step[], overrides: Partial<AssistantModel> = {}) {
  const model = {
    begin: vi.fn(async () => {}),
    step: vi.fn<Step>(async (input) => {
      const next = steps.shift();
      if (!next) throw new Error("no more fake steps");
      return next(input);
    }),
    title: vi.fn(async () => "Greetings"),
    ...overrides,
  };
  return model;
}

async function run(model: AssistantModel, text = "make a card for hello") {
  const events: AssistantEvent[] = [];
  await runTurn({ model, db, user, text, emit: (e) => events.push(e) });
  return events;
}

describe("runTurn with a fake model", () => {
  it("runs a tool-using request: tool call, tool result, reply, title and usage", async () => {
    const model = fakeModel([
      async () => reply([createCall("toolu_1")], "tool_use"),
      async ({ messages, onText }) => {
        // The second step sees the tool's result.
        const last = messages.at(-1)!;
        expect(last.role).toBe("user");
        expect(last.content).toEqual([expect.objectContaining({ type: "tool_result", tool_use_id: "toolu_1" })]);
        onText("Done: ");
        onText("1 card.");
        return reply([{ type: "text", text: "Done: 1 card." }]);
      },
    ]);
    const events = await run(model);

    // The title is written alongside the steps, so only its presence is fixed.
    expect(events.map((e) => e.type).filter((t) => t !== "title")).toEqual(["turn", "activity", "changed", "text", "text", "done"]);
    expect(events).toContainEqual({ type: "title", chatId: expect.any(String), title: "Greetings" });
    expect(events).toContainEqual({ type: "activity", tool: "create_notes", count: 1 });
    expect(model.begin).toHaveBeenCalledTimes(1);
    expect(model.title).toHaveBeenCalledWith("make a card for hello");

    const [chat] = await db.select().from(chats);
    expect(chat.title).toBe("Greetings");
    expect(await db.select().from(notes)).toHaveLength(1);
    const [turn] = await db.select().from(chatTurns);
    expect(turn.status).toBe("done");
    // User text, today's context, tool call, tool result, reply.
    const stored = await db.select().from(chatMessages).orderBy(chatMessages.seq);
    expect(stored.map((m) => m.role)).toEqual(["user", "user", "assistant", "user", "assistant"]);
    const [usage] = await db.select().from(assistantUsage);
    expect(usage).toMatchObject({ requests: 1, inputTokens: 2 * 160, outputTokens: 2 * 20 });
  });

  it("stops with the demo's error, writing nothing, when begin() refuses", async () => {
    const model = fakeModel([], {
      begin: vi.fn(async () => {
        throw new ModelLimitError("visitor_limit", 3, 3);
      }),
    });
    const events = await run(model);

    expect(events).toEqual([{ type: "error", code: "demo_visitor_limit", used: 3, limit: 3 }]);
    expect(model.step).not.toHaveBeenCalled();
    expect(model.title).not.toHaveBeenCalled();
    expect(await db.select().from(chats)).toHaveLength(0);
    expect(await db.select().from(chatMessages)).toHaveLength(0);
  });

  it("maps every ModelLimitError code", async () => {
    for (const code of ["daily_limit", "unavailable"] as const) {
      const events = await run(fakeModel([], { begin: async () => Promise.reject(new ModelLimitError(code)) }));
      expect(events).toEqual([{ type: "error", code: `demo_${code}` }]);
    }
  });

  it("checks the local Usage Limit before asking the model", async () => {
    await db.update(users).set({ usageLimit: 0 }).where(eq(users.id, ploy));
    [user] = await db.select().from(users);
    const model = fakeModel([]);
    const events = await run(model);
    expect(events).toEqual([{ type: "error", code: "usage_limit", used: 0, limit: 0 }]);
    expect(model.begin).not.toHaveBeenCalled();
  });

  it("retries unparseable model output, then succeeds", async () => {
    const malformed = async () => Promise.reject(new MalformedOutputError());
    const model = fakeModel([malformed, malformed, async () => reply([{ type: "text", text: "Hi" }])]);
    const events = await run(model);
    expect(events.at(-1)).toMatchObject({ type: "done" });
    expect(model.step).toHaveBeenCalledTimes(3);
  });

  it("gives up after too many unparseable outputs in a row and marks the turn failed", async () => {
    const malformed = async () => Promise.reject(new MalformedOutputError());
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = fakeModel([malformed, malformed, malformed]);
    const events = await run(model);
    errorLog.mockRestore();
    expect(events.at(-1)).toEqual({ type: "error", code: "failed" });
    expect(model.step).toHaveBeenCalledTimes(3);
    const [turn] = await db.select().from(chatTurns);
    expect(turn.status).toBe("error");
  });

  it("does not retry a real model failure", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = fakeModel([async () => Promise.reject(new Error("overloaded"))]);
    const events = await run(model);
    errorLog.mockRestore();
    expect(events.map((e) => e.type).filter((t) => t !== "title")).toEqual(["turn", "error"]);
    expect(model.step).toHaveBeenCalledTimes(1);
    const [turn] = await db.select().from(chatTurns);
    expect(turn.status).toBe("error");
  });

  it("reports a refusal", async () => {
    const events = await run(fakeModel([async () => reply([], "refusal")]));
    expect(events).toContainEqual({ type: "error", code: "refusal" });
    expect(events.at(-1)).toMatchObject({ type: "done" });
  });

  it("never runs a tool call cut off at max_tokens, but still answers it", async () => {
    const model = fakeModel([
      async () => reply([createCall("toolu_cut")], "max_tokens"),
      async ({ messages }) => {
        const [result] = messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[];
        expect(result).toMatchObject({ tool_use_id: "toolu_cut", is_error: true });
        return reply([{ type: "text", text: "Sorry" }]);
      },
    ]);
    const events = await run(model);
    expect(events.some((e) => e.type === "changed")).toBe(false);
    expect(await db.select().from(notes)).toHaveLength(0);
  });

  it("stops after MAX_STEPS steps", async () => {
    let n = 0;
    const model = fakeModel([], { step: vi.fn<Step>(async () => reply([createCall(`toolu_${n++}`)], "tool_use")) });
    const events = await run(model);
    expect(model.step).toHaveBeenCalledTimes(MAX_STEPS);
    expect(events.at(-1)).toMatchObject({ type: "done" });
  });

  it("keeps going without a title", async () => {
    const model = fakeModel([async () => reply([{ type: "text", text: "Hi" }])], { title: async () => null });
    const events = await run(model);
    expect(events.map((e) => e.type)).toEqual(["turn", "done"]);
  });
});
