import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { media } from "@/db/schema";
import { MAX_MEDIA_BYTES, isMediaFileName, mediaFileName, sniffMediaType } from "@/lib/core";
import type { MediaStore } from "@/lib/media/storage";

/** An upload that isn't a JPEG, PNG, WebP or GIF, or is over the size limit. */
export class MediaError extends Error {
  constructor(readonly code: "not_image" | "too_large") {
    super(code);
  }
}

/**
 * Stores one image for a User and returns its file name for the field HTML.
 * The type comes from the file's bytes, never from the browser. The same
 * picture (same SHA-256) is stored once: a second upload returns the same name.
 */
export async function saveMedia(
  db: Db,
  store: MediaStore,
  { userId, bytes }: { userId: string; bytes: Uint8Array }
): Promise<{ fileName: string }> {
  if (bytes.byteLength > MAX_MEDIA_BYTES) throw new MediaError("too_large");
  const type = sniffMediaType(bytes);
  if (!type) throw new MediaError("not_image");

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const [existing] = await db
    .select({ fileName: media.fileName })
    .from(media)
    .where(and(eq(media.userId, userId), eq(media.sha256, sha256)));
  if (existing) return existing;

  const fileName = mediaFileName(sha256, type);
  const storagePath = `${userId}/${fileName}`;
  // File first, then the row: a row never points at a missing file.
  await store.put(storagePath, bytes, type);
  await db
    .insert(media)
    .values({ userId, sha256, fileName, mimeType: type, size: bytes.byteLength, storagePath })
    .onConflictDoNothing();
  return { fileName };
}

/** A signed URL for one of the User's own images, or null when they have no image by that name. */
export async function mediaUrl(
  db: Db,
  store: MediaStore,
  { userId, fileName }: { userId: string; fileName: string }
): Promise<string | null> {
  if (!isMediaFileName(fileName)) return null;
  const [row] = await db
    .select({ storagePath: media.storagePath })
    .from(media)
    .where(and(eq(media.userId, userId), eq(media.fileName, fileName)));
  return row ? store.signedUrl(row.storagePath) : null;
}
