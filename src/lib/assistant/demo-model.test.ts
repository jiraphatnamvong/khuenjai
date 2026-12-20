import { describe, expect, it, vi } from "vitest";
import { demoModel, readEvents, type DemoProxyEvent } from "./demo-model";
import { MalformedOutputError, ModelLimitError } from "./model";

const requestId = "00000000-0000-4000-8000-000000000001";
const message = { id: "msg_1", type: "message", role: "assistant", content: [{ type: "text", text: "Hi there" }], usage: {} };

/** A streamed NDJSON response, cut into awkward chunks so lines arrive split. */
function ndjson(events: DemoProxyEvent[] | string, status = 200, chunk = 7): Response {
  const text = typeof events === "string" ? events : events.map((e) => `${JSON.stringify(e)}\n`).join("");
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunk) controller.enqueue(bytes.slice(i, i + chunk));
      controller.close();
    },
  });
  return new Response(body, { status });
}

/** A fake fetch answering each call in turn, recording the bodies sent. */
function fakeFetch(...responses: Response[]) {
  const bodies: unknown[] = [];
  const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    return next;
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, bodies };
}

describe("readEvents", () => {
  it("parses lines split across chunks, including multi-byte text and a last line without a newline", async () => {
    const events: DemoProxyEvent[] = [];
    const text = `${JSON.stringify({ type: "text", text: "สวัสดี " })}\n\n${JSON.stringify({ type: "text", text: "ครับ" })}`;
    await readEvents(ndjson(text, 200, 3), (e) => events.push(e));
    expect(events).toEqual([
      { type: "text", text: "สวัสดี " },
      { type: "text", text: "ครับ" },
    ]);
  });
});

describe("demoModel", () => {
  it("begins, streams a step's text, and resolves its message", async () => {
    const { fetch, bodies } = fakeFetch(
      ndjson([{ type: "begin", requestId }]),
      ndjson([{ type: "text", text: "Hi " }, { type: "text", text: "there" }, { type: "message", message } as DemoProxyEvent])
    );
    const model = demoModel({ fetch });
    await model.begin();
    const deltas: string[] = [];
    const messages = [{ role: "user" as const, content: [{ type: "text" as const, text: "hello" }] }];
    const result = await model.step({ messages, onText: (d) => deltas.push(d) });

    expect(deltas).toEqual(["Hi ", "there"]);
    expect(result).toEqual(message);
    expect(bodies).toEqual([{ kind: "begin" }, { kind: "step", requestId, messages }]);
  });

  it("turns the demo's limits into ModelLimitError", async () => {
    const { fetch } = fakeFetch(
      ndjson([{ type: "error", code: "demo_visitor_limit", used: 3, limit: 3 }], 429),
      ndjson([{ type: "error", code: "demo_daily_limit", used: 20, limit: 20 }], 429),
      ndjson([{ type: "error", code: "demo_unavailable" }], 503)
    );
    const model = demoModel({ fetch });
    await expect(model.begin()).rejects.toMatchObject({ name: "ModelLimitError", code: "visitor_limit", used: 3, limit: 3 });
    await expect(model.begin()).rejects.toMatchObject({ code: "daily_limit", used: 20, limit: 20 });
    await expect(model.begin()).rejects.toBeInstanceOf(ModelLimitError);
  });

  it("maps step errors: malformed output can be retried, the rest are plain failures", async () => {
    const { fetch } = fakeFetch(
      ndjson([{ type: "begin", requestId }]),
      ndjson([{ type: "text", text: "partial" }, { type: "error", code: "malformed" }]),
      ndjson([{ type: "error", code: "request_spent" }], 429),
      ndjson([{ type: "text", text: "cut off" }]),
      new Response("<html>Gateway Timeout</html>", { status: 504 })
    );
    const model = demoModel({ fetch });
    await model.begin();
    const input = { messages: [], onText: () => {} };
    await expect(model.step(input)).rejects.toBeInstanceOf(MalformedOutputError);
    const spent = model.step(input);
    await expect(spent).rejects.toThrow(/request_spent/);
    await expect(spent).rejects.not.toBeInstanceOf(ModelLimitError);
    await expect(model.step(input)).rejects.toThrow(/without a message/);
    await expect(model.step(input)).rejects.toThrow(/HTTP 504/);
  });

  it("refuses a step before begin()", async () => {
    const { fetch } = fakeFetch();
    await expect(demoModel({ fetch }).step({ messages: [], onText: () => {} })).rejects.toThrow(/begin/);
  });

  it("gets a title, and never throws for one", async () => {
    const { fetch, bodies } = fakeFetch(
      ndjson([{ type: "begin", requestId }]),
      ndjson([{ type: "title", title: "Greetings" }]),
      ndjson([{ type: "error", code: "request_spent" }], 429)
    );
    const model = demoModel({ fetch });
    expect(await model.title("hello")).toBeNull(); // no request yet: no call made
    await model.begin();
    expect(await model.title("hello")).toBe("Greetings");
    expect(await model.title("hello")).toBeNull();
    expect(bodies[1]).toEqual({ kind: "title", requestId, text: "hello" });
  });
});
