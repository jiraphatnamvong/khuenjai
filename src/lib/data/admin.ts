import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import { inviteLinks, users } from "@/db/schema";

/** Highest daily Usage Limit the Admin can set: a guard against typos, not a policy. */
export const USAGE_LIMIT_MAX = 500;

export type InviteStatus = "waiting" | "used" | "expired" | "revoked";

export type InviteRow = {
  id: string;
  note: string | null;
  createdAt: Date;
  expiresAt: Date;
  status: InviteStatus;
  usedAt: Date | null;
  usedBy: { name: string | null; email: string } | null;
};

export function inviteStatus(
  link: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
  now: Date
): InviteStatus {
  if (link.usedAt) return "used";
  if (link.revokedAt) return "revoked";
  if (link.expiresAt <= now) return "expired";
  return "waiting";
}

/** Every Invite Link, newest first, with who used it. Links are never shown again, only their status. */
export async function listInviteLinks(db: Db, now = new Date()): Promise<InviteRow[]> {
  const usedBy = alias(users, "used_by_user");
  const rows = await db
    .select({ link: inviteLinks, usedName: usedBy.name, usedEmail: usedBy.email })
    .from(inviteLinks)
    .leftJoin(usedBy, eq(usedBy.id, inviteLinks.usedBy))
    .orderBy(desc(inviteLinks.createdAt))
    .limit(100);
  return rows.map(({ link, usedName, usedEmail }) => ({
    id: link.id,
    note: link.note,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    status: inviteStatus(link, now),
    usedAt: link.usedAt,
    usedBy: usedEmail ? { name: usedName, email: usedEmail } : null,
  }));
}

/** Revokes a link nobody has used yet. Returns false when it was already used, expired or revoked. */
export async function revokeInviteLink(db: Db, { id, now = new Date() }: { id: string; now?: Date }): Promise<boolean> {
  const revoked = await db
    .update(inviteLinks)
    .set({ revokedAt: now })
    .where(
      and(eq(inviteLinks.id, id), isNull(inviteLinks.usedAt), isNull(inviteLinks.revokedAt), gt(inviteLinks.expiresAt, now))
    )
    .returning({ id: inviteLinks.id });
  return revoked.length > 0;
}

export type UserRow = Pick<typeof users.$inferSelect, "id" | "name" | "email" | "role" | "usageLimit" | "createdAt">;

/** Every User, the Admin first, then by when they joined. */
export async function listUsers(db: Db): Promise<UserRow[]> {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      usageLimit: users.usageLimit,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(users.createdAt);
  return rows.sort((a, b) => Number(b.role === "admin") - Number(a.role === "admin"));
}

export class UsageLimitError extends Error {}

/** Sets a User's daily Usage Limit for the Assistant (0 turns the Assistant off for them). */
export async function setUsageLimit(db: Db, { userId, limit }: { userId: string; limit: number }): Promise<void> {
  if (!Number.isInteger(limit) || limit < 0 || limit > USAGE_LIMIT_MAX) {
    throw new UsageLimitError(`A Usage Limit is a whole number from 0 to ${USAGE_LIMIT_MAX}.`);
  }
  const updated = await db.update(users).set({ usageLimit: limit }).where(eq(users.id, userId)).returning({ id: users.id });
  if (updated.length === 0) throw new UsageLimitError("User not found.");
}
