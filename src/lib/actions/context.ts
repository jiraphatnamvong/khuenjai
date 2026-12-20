import type { Db } from "@/db";
import type { CurrentUser } from "@/lib/auth/session";
import type { UploadResult } from "./notes";

/**
 * What an action needs from where it runs. On the server: the Supabase
 * database, the signed-in User and Next.js revalidation (see the actions.ts
 * files). In the demo: an in-browser database, the demo User, and a refresh
 * of the demo's screens. The handlers in this folder hold the logic once.
 */
export type ActionContext = {
  db: Db;
  /** The User, or null when signed out: handlers then return "signed-out" and never redirect. */
  getUser: () => Promise<CurrentUser | null>;
  /** Tells the screens showing this path that its data changed. */
  revalidate: (path: string) => void;
  /** Stores one checked picture; absent where uploads aren't offered (the demo). Server only: it hashes with node:crypto. */
  saveMedia?: (userId: string, bytes: Uint8Array) => Promise<UploadResult>;
};
