import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { INVITE_COOKIE, RETURN_COOKIE, safeReturnPath } from "@/lib/auth/cookies";
import { ensureUser } from "@/lib/auth/invites";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Where Google and the email magic link send people back. Exchanges the
 * one-time code for a session, then runs the Invite Link check (ADR 0005).
 * Anyone refused is signed out and their Supabase Auth account deleted, so
 * no stray accounts pile up.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");

  const finish = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    response.cookies.delete(INVITE_COOKIE);
    response.cookies.delete(RETURN_COOKIE);
    return response;
  };

  if (!code) return finish("/sign-in?error=link-invalid");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  const authUser = data?.user;
  if (error || !authUser?.email) return finish("/sign-in?error=link-invalid");

  const meta = authUser.user_metadata ?? {};
  const result = await ensureUser(
    getDb(),
    { id: authUser.id, email: authUser.email, name: meta.full_name ?? meta.name ?? null },
    { inviteToken: request.cookies.get(INVITE_COOKIE)?.value, adminEmail: serverEnv().ADMIN_EMAIL }
  );

  if (!result.ok) {
    await supabase.auth.signOut();
    await createSupabaseAdminClient().auth.admin.deleteUser(authUser.id);
    return finish(`/sign-in?error=${result.reason}`);
  }

  // Back to the page that sent them to sign in (?next=), else the Board.
  return finish(safeReturnPath(request.cookies.get(RETURN_COOKIE)?.value));
}
