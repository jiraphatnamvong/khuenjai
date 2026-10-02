import { z } from "zod";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { runTurn, type AssistantEvent } from "@/lib/assistant/run-turn";

/** A long request (200 Notes over several tool steps) can take a few minutes. */
export const maxDuration = 300;

const body = z.object({
  chatId: z.uuid().optional(),
  text: z.string().trim().min(1).max(8000),
});

/**
 * POST /api/assistant: runs one Assistant request and streams its events as
 * newline-delimited JSON (text deltas, tool activity, done or error).
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signed-out" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: AssistantEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The browser went away; the turn still finishes and is saved.
        }
      };
      await runTurn({
        db: getDb(),
        user,
        chatId: parsed.data.chatId,
        text: parsed.data.text,
        // No abort signal: leaving the page (a phone switching apps) lets the request finish and be saved.
        emit,
      });
      try {
        controller.close();
      } catch {
        // Already closed by a disconnect.
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
