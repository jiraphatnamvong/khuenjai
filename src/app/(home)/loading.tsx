import { cookies } from "next/headers";
import { Skeleton } from "@/components/Skeleton";
import { AppShell } from "@/components/shell/AppShell";
import { isSessionCookie } from "@/lib/auth/cookies";

/**
 * Shown at once while the page's data loads. Only someone with a session can be
 * on their way to the Board; a signed-out visitor gets the homepage, so for them
 * it draws nothing rather than flash the app's skeleton first.
 */
export default async function Loading() {
  const mayBeSignedIn = (await cookies()).getAll().some((c) => isSessionCookie(c.name));
  if (!mayBeSignedIn) return null;
  return (
    <AppShell current="home" user={null}>
      <Skeleton kind="home" />
    </AppShell>
  );
}
