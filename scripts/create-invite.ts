/**
 * Creates one Invite Link from the command line, until the Admin page exists
 * (build step 8). Usage: `npm run invite`. Needs .env.local, and the Admin
 * must have signed in once so their users row exists.
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createInviteLink } from "@/lib/auth/invites";
import { serverEnv } from "@/lib/env";

async function main() {
  const env = serverEnv();
  const db = getDb();
  const [admin] = await db.select().from(users).where(eq(users.email, env.ADMIN_EMAIL.toLowerCase()));
  if (!admin) {
    throw new Error(`No User with ${env.ADMIN_EMAIL} yet. Sign in to the app as the Admin once, then run this again.`);
  }
  const { token, expiresAt } = await createInviteLink(db, { createdBy: admin.id });
  console.log(`\nInvite Link (works once, until ${expiresAt.toLocaleString("en-GB", { timeZone: "Asia/Bangkok" })} Bangkok time):\n`);
  console.log(`  ${env.NEXT_PUBLIC_SITE_URL}/invite/${token}\n`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
