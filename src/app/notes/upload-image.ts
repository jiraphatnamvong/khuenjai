"use client";

import { MAX_MEDIA_BYTES, MEDIA_LONG_SIDE } from "@/lib/core";
import type { UploadResult } from "./actions";

export type ImageError = "not_image" | "too_large" | "failed" | "signed-out";

/**
 * Shrinks a picture to MEDIA_LONG_SIDE on its long side as JPEG (quality
 * 0.85). Transparent areas become white, not black. Every picture is redrawn,
 * even a small one, so camera data (EXIF, GPS location) never leaves the
 * phone. Animated GIFs are kept as they are.
 */
async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  const bitmap = await createImageBitmap(file);
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = Math.min(1, MEDIA_LONG_SIDE / long);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no blob"))), "image/jpeg", 0.85)
  );
}

/**
 * Shrinks and uploads one picture through `upload` (the notes action from
 * useAppEnv); returns the file name to put in the field.
 */
export async function uploadImage(
  file: File,
  upload: (form: FormData) => Promise<UploadResult>
): Promise<{ ok: true; fileName: string } | { ok: false; error: ImageError }> {
  if (!file.type.startsWith("image/")) return { ok: false, error: "not_image" };
  let blob: Blob;
  try {
    blob = await shrink(file);
  } catch {
    return { ok: false, error: "not_image" };
  }
  if (blob.size > MAX_MEDIA_BYTES) return { ok: false, error: "too_large" };
  const form = new FormData();
  form.append("file", blob, file.name);
  return upload(form).catch((): UploadResult => ({ ok: false, error: "failed" }));
}

/** The first picture in a paste or a drop, if any. */
export function imageFrom(data: DataTransfer | null): File | null {
  return [...(data?.files ?? [])].find((f) => f.type.startsWith("image/")) ?? null;
}
