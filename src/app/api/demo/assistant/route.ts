import { getDb } from "@/db";
import { usageDay } from "@/lib/core";
import { anthropicModel } from "@/lib/assistant/anthropic-model";
import { assistantConfigured, DEMO_MAX_BODY_BYTES, DEMO_MAX_TOKENS_PER_STEP, demoLimits, MAX_STEPS } from "@/lib/assistant/config";
import {
  clientAddress,
  memoryLimiterStore,
  postgresLimiterStore,
  visitorHash,
  visitorSecret,
  type LimiterStore,
} from "@/lib/assistant/demo-limiter";
import type { DemoProxyEvent } from "@/lib/assistant/demo-model";
import { asMessageParams, demoBody, demoMessagesProblem } from "@/lib/assistant/demo-request";
import { MalformedOutputError } from "@/lib/assistant/model";

/** One step can think and write a long tool call; same budget as the app's own Assistant route. */
export const maxDuration = 300;

const globalForDemo = globalThis as unknown as { kjDemoLimiter?: LimiterStore };

/** Postgres in production; in development the limits live in memory, so the live database is never touched. */
function limiter(): LimiterStore {
  if (process.env.NODE_ENV === "production") return postgresLimiterStore(getDb());
  return (globalForDemo.kjDemoLimiter ??= memoryLimiterStore());
}

const HEADERS = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" };
const line = (event: DemoProxyEvent) => `${JSON.stringify(event)}\n`;
const reply = (event: DemoProxyEvent, status = 200) => new Response(line(event), { status, headers: HEADERS });
const invalid = () => reply({ type: "error", code: "invalid" }, 400);
const unavailable = () => reply({ type: "error", code: "demo_unavailable" }, 503);

/**
 * POST /api/demo/assistant: the public demo's model calls. The demo runs the
 * Assistant in the visitor's browser against an in-browser database; only
 * the Claude calls come here, so the API key and the request parameters stay
 * on the server. `begin` claims one request (per-visitor and daily caps);
 * `step` and `title` spend it (MAX_STEPS steps and one title at most).
 * Responses are newline-delimited JSON, like /api/assistant.
 */
export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > DEMO_MAX_BODY_BYTES) return invalid();
  const raw = await request.text().catch(() => "");
  if (new TextEncoder().encode(raw).byteLength > DEMO_MAX_BODY_BYTES) return invalid();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return invalid();
  }
  const parsed = demoBody.safeParse(json);
  if (!parsed.success) return invalid();
  const body = parsed.data;

  const limits = demoLimits();
  if (!assistantConfigured() || Object.values(limits).includes(0)) return unavailable();
  const store = limiter();
  const now = new Date();

  if (body.kind === "begin") {
    const secret = visitorSecret();
    if (!secret) return unavailable();
    const claim = await store.claimRequest({
      visitor: visitorHash(clientAddress(request.headers), secret),
      day: usageDay(now).key,
      visitorLimit: limits.visitor,
      dailyLimit: limits.daily,
      now,
    });
    if (!claim.ok) return reply({ type: "error", code: `demo_${claim.code}`, used: claim.used, limit: claim.limit }, 429);
    return reply({ type: "begin", requestId: claim.requestId });
  }

  if (body.kind === "title") {
    const budget = { requests: limits.daily, inputTokens: limits.inputTokens, outputTokens: limits.outputTokens };
    if (!(await store.claimCall({ requestId: body.requestId, kind: "title", maxSteps: MAX_STEPS, budget, now })).ok) {
      return reply({ type: "error", code: "request_spent" }, 429);
    }
    return reply({ type: "title", title: await anthropicModel().title(body.text) });
  }

  if (demoMessagesProblem(body.messages)) return invalid();
  const claim = await store.claimCall({
    requestId: body.requestId,
    kind: "step",
    maxSteps: MAX_STEPS,
    budget: { requests: limits.daily, inputTokens: limits.inputTokens, outputTokens: limits.outputTokens },
    now,
  });
  if (!claim.ok) {
    return reply({ type: "error", code: claim.code === "daily_limit" ? "demo_daily_limit" : "request_spent" }, 429);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: DemoProxyEvent) => {
        try {
          controller.enqueue(encoder.encode(line(event)));
        } catch {
          // The visitor went away.
        }
      };
      try {
        // Unlike the app's route, leaving the page stops the step: nothing is saved here, so finishing would only cost money.
        const message = await anthropicModel({ maxTokens: DEMO_MAX_TOKENS_PER_STEP }).step({
          messages: asMessageParams(body),
          onText: (text) => send({ type: "text", text }),
          signal: request.signal,
        });
        // Billed input relative to plain input (Sonnet 5.5): cache writes 1.25×, cache reads 0.05×.
        const { usage } = message;
        await store.recordUsage({
          requestId: body.requestId,
          inputTokens: Math.ceil(
            usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) * 1.25 + (usage.cache_read_input_tokens ?? 0) * 0.05
          ),
          outputTokens: usage.output_tokens,
        });
        send({ type: "message", message });
      } catch (err) {
        if (err instanceof MalformedOutputError) send({ type: "error", code: "malformed" });
        else {
          if (!request.signal.aborted) console.error("Demo Assistant step failed", err);
          send({ type: "error", code: "failed" });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by a disconnect.
        }
      }
    },
  });
  return new Response(stream, { headers: HEADERS });
}
