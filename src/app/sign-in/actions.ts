"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { serverEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const callbackUrl = () => `${serverEnv().NEXT_PUBLIC_SITE_URL}/auth/callback`;

export async function signInWithGoogle() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl() },
  });
  if (error || !data.url) redirect("/sign-in?error=send-failed");
  redirect(data.url);
}

/** Emails a magic link. The Invite Link check happens in /auth/callback, not here. */
export async function sendMagicLink(formData: FormData) {
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) redirect("/sign-in?error=email-invalid");

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: callbackUrl() },
  });
  if (error) redirect("/sign-in?error=send-failed");
  redirect(`/sign-in?sent=${encodeURIComponent(email.data)}`);
}
