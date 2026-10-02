"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { INVITE_NOTE_MAX, createInviteLink } from "@/lib/auth/invites";
import { getCurrentUser } from "@/lib/auth/session";
import { USAGE_LIMIT_MAX, UsageLimitError, revokeInviteLink, setUsageLimit } from "@/lib/data/admin";
import { serverEnv } from "@/lib/env";

// Every Admin action checks the role itself (actions can be called directly)
// and answers with an error instead of redirecting.

type Failure = { ok: false; error: "forbidden" | "invalid" | "failed" };

async function requireAdminUser() {
  const user = await getCurrentUser();
  return user?.role === "admin" ? user : null;
}

/** Creates an Invite Link. Its URL is returned this once; only its hash is stored. */
export async function createInviteAction(
  note: string
): Promise<{ ok: true; id: string; url: string; expiresAt: Date } | Failure> {
  const admin = await requireAdminUser();
  if (!admin) return { ok: false, error: "forbidden" };
  const parsed = z.string().max(INVITE_NOTE_MAX * 2).safeParse(note);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const { id, token, expiresAt } = await createInviteLink(getDb(), { createdBy: admin.id, note: parsed.data });
    revalidatePath("/admin");
    return { ok: true, id, url: `${serverEnv().NEXT_PUBLIC_SITE_URL}/invite/${token}`, expiresAt };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "failed" };
  }
}

/** Revokes an Invite Link nobody has used yet. */
export async function revokeInviteAction(id: string): Promise<{ ok: true } | Failure> {
  const admin = await requireAdminUser();
  if (!admin) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const revoked = await revokeInviteLink(getDb(), { id });
  revalidatePath("/admin");
  return revoked ? { ok: true } : { ok: false, error: "invalid" };
}

/** Sets a User's daily Usage Limit for the Assistant. */
export async function setUsageLimitAction(userId: string, limit: number): Promise<{ ok: true } | Failure> {
  const admin = await requireAdminUser();
  if (!admin) return { ok: false, error: "forbidden" };
  const parsed = z
    .object({ userId: z.uuid(), limit: z.number().int().min(0).max(USAGE_LIMIT_MAX) })
    .safeParse({ userId, limit });
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    await setUsageLimit(getDb(), parsed.data);
    revalidatePath("/admin");
    return { ok: true };
  } catch (error) {
    if (error instanceof UsageLimitError) return { ok: false, error: "invalid" };
    console.error(error);
    return { ok: false, error: "failed" };
  }
}
