import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isMediaFileName } from "@/lib/core";
import { mediaUrl } from "@/lib/data/media";
import { SIGNED_URL_SECONDS, supabaseMediaStore } from "@/lib/media/storage";

/**
 * An image in a Note field: checks the session itself (the proxy skips image
 * paths), finds the User's own image by name and redirects to a signed URL of
 * the private bucket. The browser keeps the redirect a little less than the
 * URL lives, so a cached one never points at an expired URL.
 */
export async function GET(_request: Request, { params }: RouteContext<"/media/[name]">) {
  const { name } = await params;
  const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!isMediaFileName(name)) return notFound();

  const user = await getCurrentUser();
  if (!user) return notFound();
  // A row whose file is gone (or Storage failing) is answered as missing, not as a server error.
  const url = await mediaUrl(getDb(), supabaseMediaStore, { userId: user.id, fileName: name }).catch((error) => {
    console.error("Could not sign image", name, error);
    return null;
  });
  if (!url) return notFound();

  return new Response(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": `private, max-age=${SIGNED_URL_SECONDS - 600}` },
  });
}
