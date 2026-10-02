import { NextResponse, type NextRequest } from "next/server";
import { RETURN_COOKIE, RETURN_COOKIE_MAX_AGE, safeReturnPath } from "@/lib/auth/cookies";

/**
 * A signed-out person opened a Share Link: remember it for after sign-in
 * (the callback returns there), then go to the sign-in page.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/share/[token]/sign-in">) {
  const { token } = await params;
  const response = NextResponse.redirect(new URL("/sign-in", request.url));
  const back = safeReturnPath(`/share/${token}`);
  if (back !== "/") {
    response.cookies.set(RETURN_COOKIE, back, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: RETURN_COOKIE_MAX_AGE,
      path: "/",
    });
  }
  return response;
}
