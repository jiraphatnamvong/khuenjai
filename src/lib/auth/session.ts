import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CurrentUser = typeof users.$inferSelect;

/**
 * The signed-in User, or null. getClaims() verifies the session token's
 * signature, so this is safe to rely on for authorization. A Supabase Auth
 * account with no users row (never redeemed an Invite Link) counts as signed out.
 * Cached per request, so a page and its metadata share one lookup.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const authId = data?.claims.sub;
  if (!authId) return null;
  const [user] = await getDb().select().from(users).where(eq(users.id, authId));
  return user ?? null;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

/** Admin pages answer 404 to everyone else, so they don't reveal they exist. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  return user;
}
