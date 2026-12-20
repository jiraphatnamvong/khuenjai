/**
 * The Assistant's model on the server: the Claude API with the API key from
 * the environment. Used by the app's own route (POST /api/assistant) and by
 * the demo proxy (POST /api/demo/assistant), so both send exactly the same
 * request parameters. Server only: never import this from browser code.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageStreamParams } from "@anthropic-ai/sdk/resources/beta/messages";
import {
  ASSISTANT_EFFORT,
  ASSISTANT_MODEL,
  FALLBACK_BETA,
  MAX_TOKENS_PER_STEP,
  THINKING_BINDING_BETA,
  TITLE_MODEL,
} from "./config";
import { MalformedOutputError, type AssistantModel } from "./model";
import { SYSTEM_PROMPT } from "./prompt";
import { TOOLS } from "./tools";

let client: Anthropic | undefined;
const anthropic = () => (client ??= new Anthropic());

/** Every parameter of one Assistant step except the messages: the only source of truth. */
export function stepParams(
  messages: Anthropic.Beta.BetaMessageParam[],
  { maxTokens = MAX_TOKENS_PER_STEP }: { maxTokens?: number } = {}
): BetaMessageStreamParams {
  return {
    model: ASSISTANT_MODEL,
    max_tokens: maxTokens,
    system: SYSTEM_PROMPT,
    tools: TOOLS,
    messages,
    output_config: { effort: ASSISTANT_EFFORT },
    thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
    // Caches the system prompt, tools and the Chat so far; each step re-reads them at a tenth of the price.
    cache_control: { type: "ephemeral" },
    betas: [FALLBACK_BETA, THINKING_BINDING_BETA],
    fallbacks: "default",
  };
}

/** The Chat title request for a first message (Claude Haiku 4.5, a few tokens). */
export function titleParams(text: string): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: TITLE_MODEL,
    max_tokens: 40,
    messages: [
      {
        role: "user",
        content: `Write a title of 2 to 5 words, in the same language as the request, for a flashcard chat that starts with this request. Reply with the title only.\n\nRequest: """${text.slice(0, 2000)}"""`,
      },
    ],
  };
}

/** `maxTokens` lowers the output cap per step (the demo's); the app uses MAX_TOKENS_PER_STEP. */
export function anthropicModel({ maxTokens }: { maxTokens?: number } = {}): AssistantModel {
  return {
    async begin() {
      // The app's own Usage Limit (claimed by runTurn) is the only limit here.
    },

    async step({ messages, onText, signal }) {
      const stream = anthropic().beta.messages.stream(stepParams(messages, { maxTokens }), { signal });
      stream.on("text", (delta) => onText(delta));
      try {
        return await stream.finalMessage();
      } catch (err) {
        // Only tool input the SDK couldn't parse at all is worth a retry; API errors and aborts are real failures.
        if (err instanceof Anthropic.APIError || err instanceof Anthropic.APIUserAbortError) throw err;
        throw new MalformedOutputError({ cause: err });
      }
    },

    async title(text) {
      try {
        const response = await anthropic().messages.create(titleParams(text));
        const title = response.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("")
          .replace(/^["'“”]+|["'“”.]+$/g, "")
          .trim();
        return title || null;
      } catch (error) {
        // A missing title is cosmetic; the Chat still works.
        console.error("Chat title failed", error);
        return null;
      }
    },
  };
}
