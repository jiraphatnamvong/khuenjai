"use client";

import { createBrowserClient } from "@supabase/ssr";
import { IMAGE_LONG_SIDE, INLINE_PDF_BYTES, MAX_IMAGE_BYTES, MAX_PDF_BYTES } from "@/lib/assistant/source-limits";
import { publicEnv } from "@/lib/env";
import { createSourceUploadAction } from "./actions";

/** What /api/assistant accepts as a Source. */
export type SourcePayload =
  | { kind: "pdf"; name: string; data?: string; storagePath?: string }
  | { kind: "image"; name: string; mediaType: "image/jpeg"; data: string };

export type AttachError = "source_too_large" | "source_unreadable" | "offline";

export const sourceKind = (file: File): "pdf" | "image" | null =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? "pdf" : file.type.startsWith("image/") ? "image" : null;

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Shrinks a photo to about 1568 px on its long side as JPEG: smaller requests, same reading accuracy. */
async function resizePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_LONG_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.fillStyle = "#fff"; // transparent PNGs become white, not black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no blob"))), "image/jpeg", 0.85)
  );
}

/**
 * Prepares an attached file for one request. Photos are resized and sent
 * inline; small PDFs inline; large PDFs are uploaded to the private bucket
 * first (the server deletes them after the request). Nothing is kept.
 */
export async function prepareSource(file: File): Promise<SourcePayload | { error: AttachError }> {
  const kind = sourceKind(file);
  if (!kind) return { error: "source_unreadable" };
  try {
    if (kind === "image") {
      const photo = await resizePhoto(file);
      if (photo.size > MAX_IMAGE_BYTES) return { error: "source_too_large" };
      return { kind, name: file.name, mediaType: "image/jpeg", data: await blobToBase64(photo) };
    }
    if (file.size > MAX_PDF_BYTES) return { error: "source_too_large" };
    if (file.size <= INLINE_PDF_BYTES) return { kind, name: file.name, data: await blobToBase64(file) };

    const upload = await createSourceUploadAction();
    if (!upload) return { error: "offline" };
    const storage = createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey).storage;
    const { error } = await storage.from(upload.bucket).uploadToSignedUrl(upload.path, upload.token, file, {
      contentType: "application/pdf",
    });
    if (error) return { error: "offline" };
    return { kind, name: file.name, storagePath: upload.path };
  } catch {
    return { error: kind === "image" ? "source_unreadable" : "offline" };
  }
}
