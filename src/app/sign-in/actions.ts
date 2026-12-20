"use server";

import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { RETURN_COOKIE, RETURN_COOKIE_MAX_AGE, safeReturnPath } from "@/lib/auth/cookies";
import { serverEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const callbackUrl = () => `${serverEnv().NEXT_PUBLIC_SITE_URL}/auth/callback`;

/**
 * Keeps the form's ?next= for /auth/callback in a short-lived cookie, not in
 * the redirect URL, so Supabase's Redirect URLs list stays just the callback.
 * A form without one clears an older value.
 */
async function rememberNext(formData: FormData) {
  const store = await cookies();
  const next = safeReturnPath(formData.get("next"), "");
  if (!next) {
    store.delete(RETURN_COOKIE);
    return;
  }
  store.set(RETURN_COOKIE, next, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: RETURN_COOKIE_MAX_AGE,
    path: "/",
  });
}

export async function signInWithGoogle(formData: FormData) {
  await rememberNext(formData);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl() },
  });
  if (error || !data.url) redirect("/sign-in?error=send-failed");
  // Google's own sign-in page, not one of ours.
  redirect(data.url as Route);
}

/** Emails a magic link. The Invite Link check happens in /auth/callback, not here. */
export async function sendMagicLink(formData: FormData) {
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) redirect("/sign-in?error=email-invalid");

  await rememberNext(formData);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: callbackUrl() },
  });
  if (error) redirect("/sign-in?error=send-failed");
  redirect(`/sign-in?sent=${encodeURIComponent(email.data)}`);
}
