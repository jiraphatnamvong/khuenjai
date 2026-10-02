/**
 * The private `media` bucket (docs/stack.md: Media). Server only: it uses the
 * secret key. Files live at `<userId>/<file name>`; nobody reads the bucket
 * directly, only through short-lived signed URLs from /media/<name>.
 */
import { MAX_MEDIA_BYTES, MEDIA_TYPES, type MediaType } from "@/lib/core";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const MEDIA_BUCKET = "media";
/** How long a signed image URL works; /media/<name> answers are cached a little less. */
export const SIGNED_URL_SECONDS = 60 * 60;

let bucketReady = false;

async function ensureBucket() {
  if (bucketReady) return;
  const storage = createSupabaseAdminClient().storage;
  const { data } = await storage.getBucket(MEDIA_BUCKET);
  if (!data) {
    const { error } = await storage.createBucket(MEDIA_BUCKET, {
      public: false,
      fileSizeLimit: MAX_MEDIA_BYTES,
      allowedMimeTypes: Object.keys(MEDIA_TYPES),
    });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketReady = true;
}

export type MediaStore = {
  put: (path: string, bytes: Uint8Array, type: MediaType) => Promise<void>;
  signedUrl: (path: string) => Promise<string>;
  /** Copies a stored file to another path (a shared Deck's pictures into the new owner's folder). */
  copy: (from: string, to: string) => Promise<void>;
};

export const supabaseMediaStore: MediaStore = {
  async put(path, bytes, type) {
    await ensureBucket();
    // Upsert: the same picture has the same path, so a retry or a second upload just rewrites it.
    const { error } = await createSupabaseAdminClient()
      .storage.from(MEDIA_BUCKET)
      .upload(path, bytes, { contentType: type, upsert: true, cacheControl: "31536000" });
    if (error) throw error;
  },
  async copy(from, to) {
    await ensureBucket();
    const { error } = await createSupabaseAdminClient().storage.from(MEDIA_BUCKET).copy(from, to);
    // Already there (the same picture copied before) is fine: names are content hashes.
    if (error && !/exists/i.test(error.message)) throw error;
  },
  async signedUrl(path) {
    const { data, error } = await createSupabaseAdminClient()
      .storage.from(MEDIA_BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);
    if (error || !data) throw error ?? new Error("No signed URL");
    return data.signedUrl;
  },
};
