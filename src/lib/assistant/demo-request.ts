/**
 * What the demo proxy (POST /api/demo/assistant) accepts. The browser sends
 * only the messages: the model, system prompt, tools and max_tokens are
 * always the server's own (./anthropic-model). The demo is text only, so any
 * image, document or other media block is refused, and so is anything the
 * app itself never sends (string content, cache_control, unknown user blocks).
 */
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { DEMO_MAX_MESSAGES, DEMO_MAX_REQUEST_CHARS } from "./config";

const block = z.looseObject({ type: z.string() });
const message = z.strictObject({ role: z.enum(["user", "assistant"]), content: z.array(block).min(1).max(200) });

export const demoBody = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("begin") }),
  z.strictObject({ kind: z.literal("step"), requestId: z.uuid(), messages: z.array(message).min(1).max(DEMO_MAX_MESSAGES) }),
  z.strictObject({ kind: z.literal("title"), requestId: z.uuid(), text: z.string().trim().min(1).max(8000) }),
]);

export type DemoBody = z.infer<typeof demoBody>;

/** Block types the model may have written (assistant messages; "fallback" marks a refusal fallback hop); runTurn stores them verbatim. */
const ASSISTANT_BLOCKS = new Set(["text", "thinking", "redacted_thinking", "tool_use", "fallback"]);
/** Block types runTurn writes as the User: their text and tool results. */
const USER_BLOCKS = new Set(["text", "tool_result"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Why the messages can't be sent through the demo, or null when they can. */
export function demoMessagesProblem(messages: { role: "user" | "assistant"; content: Record<string, unknown>[] }[]): string | null {
  if (messages.at(-1)?.role !== "user") return "the last message must be the User's";
  for (const m of messages) {
    const allowed = m.role === "user" ? USER_BLOCKS : ASSISTANT_BLOCKS;
    for (const b of m.content) {
      if (!allowed.has(b.type as string)) return `${m.role} block type "${b.type}" is not allowed`;
      if ("cache_control" in b) return "cache_control is set by the server";
      if (b.type === "text") {
        if (typeof b.text !== "string") return "text block without text";
        if (m.role === "user" && b.text.length > DEMO_MAX_REQUEST_CHARS) return "user text is too long";
        if ("citations" in b && b.citations != null) return "citations are not allowed";
      }
      if (b.type === "tool_result") {
        const content = b.content;
        if (content !== undefined && typeof content !== "string") {
          // The app's tool results are strings; text blocks are harmless, media isn't.
          if (!Array.isArray(content) || !content.every((c) => isRecord(c) && c.type === "text" && typeof c.text === "string" && !("cache_control" in c))) {
            return "tool_result may hold text only";
          }
        }
      }
    }
  }
  return null;
}

/** The checked messages, typed for the SDK. */
export const asMessageParams = (messages: DemoBody & { kind: "step" }) => messages.messages as unknown as Anthropic.Beta.BetaMessageParam[];
