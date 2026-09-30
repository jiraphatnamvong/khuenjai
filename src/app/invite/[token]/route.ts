import { NextResponse, type NextRequest } from "next/server";
import { INVITE_COOKIE, INVITE_COOKIE_MAX_AGE } from "@/lib/auth/cookies";

/**
 * An Invite Link: /invite/<token>. The token is only checked on sign-in (in
 * one transaction with creating the User), so here it is just remembered in
 * a cookie while the person signs in with Google or a magic link.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const response = NextResponse.redirect(new URL("/sign-in?invited=1", request.url));
  response.cookies.set(INVITE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: INVITE_COOKIE_MAX_AGE,
    path: "/",
  });
  return response;
}
