import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { proxyRedirect } from "@/lib/auth/proxy-rules";

/**
 * Runs before each page request (Next.js 16 "proxy", formerly middleware).
 * It refreshes the Supabase session cookie so pages see a valid token, then
 * sends a request on early where the path calls for it (proxyRedirect): a
 * signed-in person at / to the Board, a signed-out one at a private page to
 * sign in. It is not the auth check: pages and actions verify the User
 * themselves (src/lib/auth/session.ts).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  let refreshHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          refreshHeaders = { ...headers };
          Object.entries(refreshHeaders).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    }
  );

  // Refreshes the token if it has expired, and says whether there is a session.
  const { data } = await supabase.auth.getClaims();
  // Only page loads are sent on. A Server Action is a POST to the page's own
  // path: redirected, it would fail as "unexpected response" instead of
  // answering "signed out" itself, as every action does.
  const pageLoad = (request.method === "GET" || request.method === "HEAD") && !request.headers.has("next-action");
  if (!pageLoad) return response;
  const target = proxyRedirect({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    signedIn: Boolean(data?.claims.sub),
  });
  if (!target) return response;

  // A refreshed session must reach the browser on the redirect too.
  const redirect = NextResponse.redirect(new URL(target, request.url), 307);
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  Object.entries(refreshHeaders).forEach(([key, value]) => redirect.headers.set(key, value));
  return redirect;
}

export const config = {
  // Skip static files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)"],
};
