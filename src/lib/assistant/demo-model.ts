/**
 * The demo's model, in the browser: every model call goes through the
 * rate-limited proxy POST /api/demo/assistant, which owns the API key and all
 * request parameters. begin() claims one demo request; step() and title()
 * spend that request's calls. One demoModel() runs one request at a time.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { MalformedOutputError, ModelLimitError, type AssistantModel } from "./model";

export const DEMO_ASSISTANT_ENDPOINT = "/api/demo/assistant";

/** What the proxy streams back, one JSON object per line. */
export type DemoProxyEvent =
  | { type: "begin"; requestId: string }
  | { type: "text"; text: string }
  | { type: "message"; message: Anthropic.Beta.BetaMessage }
  | { type: "title"; title: string | null }
  | {
      type: "error";
      code:
        | "demo_visitor_limit"
        | "demo_daily_limit"
        | "demo_unavailable"
        /** The model's output couldn't be parsed; worth a retry. */
        | "malformed"
        /** This request has used all its model calls, or it expired. */
        | "request_spent"
        | "invalid"
        | "failed";
      used?: number;
      limit?: number;
    };

/** Calls onEvent for each line of an NDJSON response body, as it arrives. */
export async function readEvents(response: Response, onEvent: (event: DemoProxyEvent) => void): Promise<void> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  const flush = (line: string) => {
    if (line.trim()) onEvent(JSON.parse(line) as DemoProxyEvent);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffered += decoder.decode(value, { stream: true });
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    lines.forEach(flush);
  }
  flush(buffered + decoder.decode());
}

/** A proxy error as the error runTurn understands. */
function toError(event: Extract<DemoProxyEvent, { type: "error" }>): Error {
  switch (event.code) {
    case "demo_visitor_limit":
      return new ModelLimitError("visitor_limit", event.used, event.limit);
    case "demo_daily_limit":
      return new ModelLimitError("daily_limit", event.used, event.limit);
    case "demo_unavailable":
      return new ModelLimitError("unavailable");
    case "malformed":
      return new MalformedOutputError();
    default:
      return new Error(`Demo Assistant: ${event.code}`);
  }
}

export function demoModel({
  endpoint = DEMO_ASSISTANT_ENDPOINT,
  fetch: fetcher = (...args) => fetch(...args),
}: { endpoint?: string; fetch?: typeof fetch } = {}): AssistantModel {
  let requestId: string | null = null;

  /** Posts one call and collects its events; the first error event is thrown. */
  async function call(body: object, onEvent: (event: DemoProxyEvent) => void, signal?: AbortSignal): Promise<void> {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    // A holder, not a `let`: TypeScript can't see assignments made inside the callback.
    const failed: { error?: Extract<DemoProxyEvent, { type: "error" }> } = {};
    try {
      await readEvents(response, (event) => {
        if (event.type === "error") failed.error ??= event;
        else if (!failed.error) onEvent(event);
      });
    } catch (err) {
      // A body that isn't NDJSON (a platform error page): the status says more than the parse error.
      if (response.ok) throw err;
    }
    if (failed.error) throw toError(failed.error);
    if (!response.ok) throw new Error(`Demo Assistant: HTTP ${response.status}`);
  }

  return {
    async begin() {
      requestId = null;
      const got: { requestId?: string } = {};
      await call({ kind: "begin" }, (event) => {
        if (event.type === "begin") got.requestId = event.requestId;
      });
      if (!got.requestId) throw new Error("Demo Assistant: no request id");
      requestId = got.requestId;
    },

    async step({ messages, onText, signal }) {
      if (!requestId) throw new Error("Demo Assistant: begin() was not called");
      const got: { message?: Anthropic.Beta.BetaMessage } = {};
      await call(
        { kind: "step", requestId, messages },
        (event) => {
          if (event.type === "text") onText(event.text);
          else if (event.type === "message") got.message = event.message;
        },
        signal
      );
      if (!got.message) throw new Error("Demo Assistant: the step ended without a message");
      return got.message;
    },

    async title(text) {
      if (!requestId) return null;
      try {
        const got: { title?: string | null } = {};
        await call({ kind: "title", requestId, text }, (event) => {
          if (event.type === "title") got.title = event.title;
        });
        return got.title ?? null;
      } catch {
        // A missing title is cosmetic.
        return null;
      }
    },
  };
}
