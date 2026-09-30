import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { inviteLinks, users } from "@/db/schema";

/** How long an Invite Link works after the Admin creates it. */
export const INVITE_TTL_DAYS = 7;

/** A new Invite Link token and its hash. Only the hash is stored. */
export function newInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createInviteLink(
  db: Db,
  { createdBy, now = new Date() }: { createdBy: string; now?: Date }
): Promise<{ token: string; expiresAt: Date }> {
  const { token, tokenHash } = newInviteToken();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(inviteLinks).values({ tokenHash, createdBy, expiresAt, createdAt: now });
  return { token, expiresAt };
}

/** Who Supabase Auth says just signed in. */
export type AuthIdentity = { id: string; email: string; name?: string | null };

export type SignUpRefusal = "invite-required" | "invite-invalid" | "invite-used" | "invite-expired";

export type EnsureUserResult =
  | { ok: true; user: typeof users.$inferSelect; created: boolean }
  | { ok: false; reason: SignUpRefusal };

/**
 * Runs on every sign-in (ADR 0005). An existing User just signs in. A new
 * person becomes a User only by redeeming an unused, unexpired Invite Link,
 * except the first Admin, whose email is set by the ADMIN_EMAIL environment
 * variable. Redeeming the link and creating the User happen in one
 * transaction, so a link can never make two Users.
 */
export async function ensureUser(
  db: Db,
  identity: AuthIdentity,
  { inviteToken, adminEmail, now = new Date() }: { inviteToken?: string | null; adminEmail: string; now?: Date }
): Promise<EnsureUserResult> {
  const [existing] = await db.select().from(users).where(eq(users.id, identity.id));
  if (existing) return { ok: true, user: existing, created: false };

  const profile = { id: identity.id, email: identity.email.toLowerCase(), name: identity.name ?? null };

  if (profile.email === adminEmail.toLowerCase()) {
    const [user] = await db.insert(users).values({ ...profile, role: "admin" }).returning();
    return { ok: true, user, created: true };
  }

  if (!inviteToken) return { ok: false, reason: "invite-required" };

  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(inviteLinks)
      .where(eq(inviteLinks.tokenHash, hashInviteToken(inviteToken)))
      .for("update");
    if (!invite) return { ok: false, reason: "invite-invalid" } as const;
    if (invite.usedAt) return { ok: false, reason: "invite-used" } as const;
    if (invite.expiresAt <= now) return { ok: false, reason: "invite-expired" } as const;

    const [user] = await tx.insert(users).values(profile).returning();
    // The used_at check repeats the guard above inside the same statement.
    await tx
      .update(inviteLinks)
      .set({ usedBy: user.id, usedAt: now })
      .where(and(eq(inviteLinks.id, invite.id), isNull(inviteLinks.usedAt)));
    return { ok: true, user, created: true } as const;
  });
}
