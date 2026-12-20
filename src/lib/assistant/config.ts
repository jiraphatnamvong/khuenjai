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

// ── The public demo's Assistant (POST /api/demo/assistant) ────────────────
// The demo runs runTurn in the visitor's browser; only model calls reach the
// server, through a proxy that caps the owner's spend. A request is one
// User message: at most MAX_STEPS model steps plus one title.

/** Demo requests per visitor (hashed IP) per Asia/Bangkok day. */
export const DEMO_VISITOR_LIMIT = 3;
/** Demo requests per day across all visitors that reach the model (opening one without using it doesn't count). */
export const DEMO_DAILY_LIMIT = 20;
/**
 * The demo's daily token budget across all visitors: the owner's real money
 * cap, since a request's size is up to its sender. Input is weighted as the
 * API bills it relative to plain input (cache writes 1.25×, reads 0.05×); see
 * the route. At Sonnet 5.5's list prices ($2 in, $10 out per million, checked
 * 2026-12-20) this is at most about $3 a day, and room for about 20 typical
 * requests (a few Notes each).
 */
export const DEMO_DAILY_INPUT_TOKENS = 1_000_000;
export const DEMO_DAILY_OUTPUT_TOKENS = 100_000;
/** A demo step's output cap: plenty for a reply or a few dozen Notes, a quarter of the app's. */
export const DEMO_MAX_TOKENS_PER_STEP = 8_000;
/** A demo request's id stops working this long after it was claimed. */
export const DEMO_REQUEST_TTL_MS = 60 * 60 * 1000;
/** Largest proxy request body (the whole demo Chat so far, as JSON). */
export const DEMO_MAX_BODY_BYTES = 200_000;
/** Most messages in one demo step (a Chat a few requests long has far fewer). */
export const DEMO_MAX_MESSAGES = 300;
/** Longest text the visitor may type into one demo request (the demo_too_long message says 2,000). */
export const DEMO_MAX_REQUEST_CHARS = 2000;

/** A non-negative whole number from the environment, or the default. */
function envLimit(value: string | undefined, fallback: number): number {
  const n = Number(value?.trim());
  return value?.trim() && Number.isInteger(n) && n >= 0 ? n : fallback;
}

/**
 * The demo's limits, overridable on the server by DEMO_ASSISTANT_VISITOR_LIMIT,
 * DEMO_ASSISTANT_DAILY_LIMIT, DEMO_ASSISTANT_DAILY_INPUT_TOKENS and
 * DEMO_ASSISTANT_DAILY_OUTPUT_TOKENS; any of them set to 0 turns the demo
 * Assistant off.
 */
export function demoLimits(): { visitor: number; daily: number; inputTokens: number; outputTokens: number } {
  return {
    visitor: envLimit(process.env.DEMO_ASSISTANT_VISITOR_LIMIT, DEMO_VISITOR_LIMIT),
    daily: envLimit(process.env.DEMO_ASSISTANT_DAILY_LIMIT, DEMO_DAILY_LIMIT),
    inputTokens: envLimit(process.env.DEMO_ASSISTANT_DAILY_INPUT_TOKENS, DEMO_DAILY_INPUT_TOKENS),
    outputTokens: envLimit(process.env.DEMO_ASSISTANT_DAILY_OUTPUT_TOKENS, DEMO_DAILY_OUTPUT_TOKENS),
  };
}
