import { describe, expect, it } from "vitest";
import { demoBody, demoMessagesProblem } from "./demo-request";

const requestId = "00000000-0000-4000-8000-000000000001";
const userText = (text: string) => ({ role: "user" as const, content: [{ type: "text", text }] });

/** A transcript shaped like the one runTurn builds. */
const transcript = [
  userText("make a card for hello"),
  userText("(App context, not from the User: today is ...)"),
  {
    role: "assistant" as const,
    content: [
      { type: "thinking", thinking: "", signature: "sig" },
      { type: "text", text: "On it.", citations: null },
      { type: "tool_use", id: "toolu_1", name: "create_notes", input: {} },
    ],
  },
  { role: "user" as const, content: [{ type: "tool_result", tool_use_id: "toolu_1", content: '{"ok":[]}' }] },
];

describe("demo proxy body", () => {
  it("accepts the three kinds and nothing else", () => {
    expect(demoBody.safeParse({ kind: "begin" }).success).toBe(true);
    expect(demoBody.safeParse({ kind: "title", requestId, text: "hello" }).success).toBe(true);
    expect(demoBody.safeParse({ kind: "step", requestId, messages: transcript }).success).toBe(true);
    expect(demoBody.safeParse({ kind: "step", requestId: "nope", messages: transcript }).success).toBe(false);
    // The model, system prompt, tools and max_tokens are the server's own.
    expect(demoBody.safeParse({ kind: "step", requestId, messages: transcript, model: "claude-opus-5-5" }).success).toBe(false);
    expect(demoBody.safeParse({ kind: "step", requestId, messages: transcript, max_tokens: 64000 }).success).toBe(false);
    expect(demoBody.safeParse({ kind: "step", requestId, messages: [{ role: "system", content: [{ type: "text" }] }] }).success).toBe(false);
    expect(demoBody.safeParse({ kind: "step", requestId, messages: [{ role: "user", content: "string content" }] }).success).toBe(false);
  });

  it("allows a transcript like runTurn's", () => {
    expect(demoMessagesProblem(transcript)).toBeNull();
  });

  it("refuses media, cache_control and blocks the app never sends", () => {
    const withUser = (content: Record<string, unknown>[]) => [...transcript, { role: "user" as const, content }];
    expect(demoMessagesProblem(withUser([{ type: "image", source: { type: "base64", media_type: "image/png", data: "QQ==" } }]))).toMatch(/image/);
    expect(demoMessagesProblem(withUser([{ type: "document", source: {} }]))).toMatch(/document/);
    expect(demoMessagesProblem(withUser([{ type: "search_result", source: "x", title: "t", content: [] }]))).toMatch(/search_result/);
    expect(demoMessagesProblem(withUser([{ type: "text", text: "hi", cache_control: { type: "ephemeral" } }]))).toMatch(/cache_control/);
    expect(
      demoMessagesProblem(withUser([{ type: "tool_result", tool_use_id: "t", content: [{ type: "image", source: {} }] }]))
    ).toMatch(/tool_result/);
    const assistantImage = [transcript[0], { role: "assistant" as const, content: [{ type: "image", source: {} }] }, transcript[0]];
    expect(demoMessagesProblem(assistantImage)).toMatch(/image/);
  });

  it("limits the User's text and wants the User to speak last", () => {
    expect(demoMessagesProblem([userText("x".repeat(2000))])).toBeNull();
    expect(demoMessagesProblem([userText("x".repeat(2001))])).toMatch(/too long/);
    expect(demoMessagesProblem(transcript.slice(0, 3))).toMatch(/last message/);
  });
});
