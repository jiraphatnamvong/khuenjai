/**
 * The parts of Sources that runTurn needs: no server-only imports, so the
 * demo can run runTurn in the browser. Reading, checking and storing files
 * stays in ./sources (server only).
 */
import type { ImageType } from "./source-limits";

/** A Source ready to send to Claude. */
export type ReadySource =
  | { kind: "pdf"; name: string; pages: number; data: string }
  | { kind: "image"; name: string; mediaType: ImageType; data: string };

/** The Claude content block for a Source. */
export function sourceBlock(source: ReadySource) {
  return source.kind === "pdf"
    ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: source.data }, title: source.name } as const)
    : ({ type: "image", source: { type: "base64", media_type: source.mediaType, data: source.data } } as const);
}

/** What stays in the Chat instead of the file: the model sees this in later requests. */
export function sourcePlaceholder(source: { kind: "pdf" | "image"; name: string; pages?: number | null }): string {
  const what = source.kind === "pdf" ? `a PDF "${source.name}"${source.pages ? ` (${source.pages} pages)` : ""}` : `a photo "${source.name}"`;
  return `(The User attached ${what} to this message. It was read for this request only and is not kept; if they want more from it, they attach it again.)`;
}
