/**
 * The Claude model behind one Assistant request, as runTurn sees it. The app
 * uses anthropicModel() (./anthropic-model, server only): straight to the
 * Claude API. The public demo runs runTurn in the browser with demoModel()
 * (./demo-model), which sends each model call through the rate-limited
 * /api/demo/assistant proxy. Either way the request parameters live in one
 * place on the server, so the demo can never drift from the real Assistant.
 *
 * Browser-safe: only type imports from the SDK.
 */
import type Anthropic from "@anthropic-ai/sdk";

export interface AssistantModel {
  /**
   * Called once per request after the local Usage Limit claim and before
   * anything is written; may throw ModelLimitError.
   */
  begin(): Promise<void>;
  /**
   * One model step with the Assistant's own parameters (model, system prompt,
   * tools, thinking, effort, caching, betas, fallbacks, max_tokens); the
   * caller passes only the messages. Streams text deltas via onText and
   * resolves to the final message. Throws MalformedOutputError when the
   * model's output couldn't be parsed (worth retrying), anything else on a
   * real failure.
   */
  step(input: {
    messages: Anthropic.Beta.BetaMessageParam[];
    onText: (delta: string) => void;
    signal?: AbortSignal;
  }): Promise<Anthropic.Beta.BetaMessage>;
  /** A 2–5 word Chat title for the first request text, or null. Never throws. */
  title(text: string): Promise<string | null>;
}

/** The demo's limits refused this request before anything was written. */
export class ModelLimitError extends Error {
  constructor(
    public code: "visitor_limit" | "daily_limit" | "unavailable",
    public used?: number,
    public limit?: number
  ) {
    super(`Assistant model limit: ${code}`);
    this.name = "ModelLimitError";
  }
}

/** The model's output (usually streamed tool input) couldn't be parsed; runTurn retries the step. */
export class MalformedOutputError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("The model's output could not be parsed", options);
    this.name = "MalformedOutputError";
  }
}
