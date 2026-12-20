import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { MediaError, saveMedia } from "@/lib/data/media";
import { supabaseMediaStore } from "@/lib/media/storage";
import type { ActionContext } from "./context";

/** The context every server action runs its handler in: Supabase, the signed-in User, Next.js revalidation. */
export function serverActionContext(): ActionContext {
  const db = getDb();
  return {
    db,
    getUser: getCurrentUser,
    revalidate: (path) => revalidatePath(path),
    async saveMedia(userId, bytes) {
      try {
        const { fileName } = await saveMedia(db, supabaseMediaStore, { userId, bytes });
        return { ok: true, fileName };
      } catch (error) {
        if (error instanceof MediaError) return { ok: false, error: error.code };
        console.error(error);
        return { ok: false, error: "failed" };
      }
    },
  };
}
