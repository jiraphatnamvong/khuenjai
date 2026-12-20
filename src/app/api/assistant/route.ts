import { z } from "zod";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { anthropicModel } from "@/lib/assistant/anthropic-model";
import { assistantConfigured } from "@/lib/assistant/config";
import { runTurn, type AssistantEvent } from "@/lib/assistant/run-turn";
import {
  IMAGE_TYPES,
  INLINE_PDF_BYTES,
  MAX_IMAGE_BYTES,
  SourceError,
  deleteSource,
  downloadSource,
  isOwnSourcePath,
  preparePdf,
  prepareImage,
  type ReadySource,
} from "@/lib/assistant/sources";

/** A long request (200 Notes over several tool steps, or a 30-page PDF) can take a few minutes. */
export const maxDuration = 300;

/** Base64 is a third bigger than the file. */
const b64 = (bytes: number) => z.string().max(Math.ceil((bytes * 4) / 3) + 16);

const source = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("pdf"),
    name: z.string().trim().min(1).max(200),
    data: b64(INLINE_PDF_BYTES).optional(),
    storagePath: z.string().max(200).optional(),
  }),
  z.object({
    kind: z.literal("image"),
    name: z.string().trim().min(1).max(200),
    mediaType: z.enum(IMAGE_TYPES),
    data: b64(MAX_IMAGE_BYTES),
  }),
]);

const body = z.object({
  chatId: z.uuid().optional(),
  text: z.string().trim().min(1).max(8000),
  source: source.optional(),
});

const fromBase64 = (data: string) => new Uint8Array(Buffer.from(data, "base64"));

/**
 * POST /api/assistant: runs one Assistant request and streams its events as
 * newline-delimited JSON (text deltas, tool activity, done or error). A
 * Source comes inline (photos, small PDFs) or as a path in the private
 * bucket (large PDFs), which is deleted when the request ends.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signed-out" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { chatId, text, source: input } = parsed.data;
  const uploaded = input?.kind === "pdf" && input.storagePath ? input.storagePath : null;
  if (uploaded && !isOwnSourcePath(user.id, uploaded)) return Response.json({ error: "invalid" }, { status: 400 });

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
      try {
        let ready: ReadySource | undefined;
        if (input) {
          try {
            if (input.kind === "image") ready = prepareImage(input.name, input.mediaType, fromBase64(input.data));
            else if (uploaded) ready = await preparePdf(input.name, await downloadSource(uploaded));
            else if (input.data) ready = await preparePdf(input.name, fromBase64(input.data));
            else throw new SourceError("unreadable");
          } catch (err) {
            if (!(err instanceof SourceError)) throw err;
            // Checked before the Usage Limit is counted, so a bad file costs nothing.
            emit({ type: "error", code: `source_${err.code}` });
            return;
          }
        }
        if (!assistantConfigured()) {
          emit({ type: "error", code: "not_configured" });
          return;
        }
        await runTurn({
          model: anthropicModel(),
          db: getDb(),
          user,
          chatId,
          text,
          source: ready,
          // No abort signal: leaving the page (a phone switching apps) lets the request finish and be saved.
          emit,
        });
      } finally {
        if (uploaded) await deleteSource(uploaded);
        try {
          controller.close();
        } catch {
          // Already closed by a disconnect.
        }
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
