/**
 * The Assistant's settings in one place (docs/stack.md). Chosen with the User
 * on 2026-10-02: Claude Sonnet 5.5 for Chat replies (about $5 a month at five
 * messages a day), Claude Haiku 4.5 for the short Chat titles.
 */
export const ASSISTANT_MODEL = "claude-sonnet-5-5";
export const TITLE_MODEL = "claude-haiku-4-5";

/** Sonnet 5.5's recommended starting point for multi-step tool use. */
export const ASSISTANT_EFFORT = "medium" as const;

/** Room for thinking plus a reply or a 200-Note tool call in one step. */
export const MAX_TOKENS_PER_STEP = 32_000;

/** At most this many model steps (each may call tools) per User request (ADR 0006). */
export const MAX_STEPS = 20;

/** A Chat stops taking messages past this many turns; the User starts a New Chat (history is never trimmed). */
export const MAX_TURNS_PER_CHAT = 40;

/**
 * Server-side refusal fallback: a request declined by a safety classifier is
 * re-run on Anthropic's recommended model for that category, in the same call.
 */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/**
 * A Source is never stored, so a later request sends a short note where the
 * file was: earlier history changed. With this, the API drops the reasoning
 * notes (thinking blocks) that were tied to the old history instead of
 * refusing the request; text, tool calls and results all stay.
 */
export const THINKING_BINDING_BETA = "thinking-binding-controls-2026-08-01";

/** Whether an Anthropic API key is set; the Assistant is off without one. */
export function assistantConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}
