/**
 * Sources (docs/requirements.md "The Assistant", docs/stack.md step 6): a PDF
 * or a photo the User attaches to one request. A Source is sent to Claude with
 * that request only and never stored: small files come inside the request;
 * PDFs too big for one request (Vercel's 4.5 MB limit) go to a private
 * temporary bucket by signed upload URL, are read once, and are deleted right
 * after the request.
 */
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

import { MAX_IMAGE_BYTES, MAX_PDF_BYTES, MAX_PDF_PAGES, type ImageType } from "./source-limits";

export * from "./source-limits";
export const SOURCE_BUCKET = "sources";

/** A Source ready to send to Claude. */
export type ReadySource =
  | { kind: "pdf"; name: string; pages: number; data: string }
  | { kind: "image"; name: string; mediaType: ImageType; data: string };

export class SourceError extends Error {
  constructor(readonly code: "too_long" | "too_large" | "unreadable") {
    super(code);
  }
}

/** Checks a PDF: size, and page count with pdf-lib (scanned and Thai PDFs are fine; Claude reads the page images). */
export async function preparePdf(name: string, bytes: Uint8Array): Promise<ReadySource> {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new SourceError("too_large");
  let pages: number;
  try {
    pages = (await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
  } catch {
    throw new SourceError("unreadable");
  }
  if (pages > MAX_PDF_PAGES) throw new SourceError("too_long");
  return { kind: "pdf", name, pages, data: Buffer.from(bytes).toString("base64") };
}

export function prepareImage(name: string, mediaType: ImageType, bytes: Uint8Array): ReadySource {
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new SourceError("too_large");
  return { kind: "image", name, mediaType, data: Buffer.from(bytes).toString("base64") };
}

let bucketReady = false;

/** Creates the private bucket the first time it is needed. */
async function ensureBucket() {
  if (bucketReady) return;
  const storage = createSupabaseAdminClient().storage;
  const { data } = await storage.getBucket(SOURCE_BUCKET);
  if (!data) {
    const { error } = await storage.createBucket(SOURCE_BUCKET, {
      public: false,
      fileSizeLimit: MAX_PDF_BYTES,
      allowedMimeTypes: ["application/pdf"],
    });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketReady = true;
}

/** A one-time upload URL for a large PDF, under the User's own folder. */
export async function createSourceUpload(userId: string): Promise<{ path: string; token: string }> {
  await ensureBucket();
  const path = `${userId}/${randomUUID()}.pdf`;
  const { data, error } = await createSupabaseAdminClient().storage.from(SOURCE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("No upload URL");
  return { path, token: data.token };
}

/** Whether a bucket path belongs to this User (so nobody can make the server read someone else's file). */
export function isOwnSourcePath(userId: string, path: string): boolean {
  return new RegExp(`^${userId}/[0-9a-f-]{36}\\.pdf$`).test(path);
}

export async function downloadSource(path: string): Promise<Uint8Array> {
  const { data, error } = await createSupabaseAdminClient().storage.from(SOURCE_BUCKET).download(path);
  if (error || !data) throw new SourceError("unreadable");
  return new Uint8Array(await data.arrayBuffer());
}

/** Deletes an uploaded Source; failures are logged, a cleanup job removes leftovers later. */
export async function deleteSource(path: string): Promise<void> {
  const { error } = await createSupabaseAdminClient().storage.from(SOURCE_BUCKET).remove([path]);
  if (error) console.error("Could not delete Source", path, error.message);
}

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
