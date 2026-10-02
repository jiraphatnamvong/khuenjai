import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createTestDb } from "@/db/test-db";
import { createInviteLink, ensureUser } from "@/lib/auth/invites";
import { UsageLimitError, listInviteLinks, listUsers, revokeInviteLink, setUsageLimit } from "./admin";

const ADMIN = "ploy@example.com";
const now = new Date("2026-10-02T03:00:00Z");
const later = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
const friend = { id: "00000000-0000-4000-8000-000000000002", email: "mint@example.com", name: "Mint" };

let db: Db;
let adminId: string;

beforeEach(async () => {
  ({ db } = await createTestDb());
  const admin = await ensureUser(db, { id: "00000000-0000-4000-8000-000000000001", email: ADMIN, name: "Ploy" }, { adminEmail: ADMIN, now });
  if (!admin.ok) throw new Error("admin bootstrap failed");
  adminId = admin.user.id;
});

describe("Invite Links for the Admin page", () => {
  it("lists each link's status and who used it, newest first, with its note", async () => {
    const used = await createInviteLink(db, { createdBy: adminId, note: "  For Mint  ", now });
    await ensureUser(db, friend, { inviteToken: used.token, adminEmail: ADMIN, now: later(1) });
    const waiting = await createInviteLink(db, { createdBy: adminId, now: later(2) });
    await createInviteLink(db, { createdBy: adminId, now: later(-10) });

    const rows = await listInviteLinks(db, later(3));
    expect(rows.map((r) => r.status)).toEqual(["waiting", "used", "expired"]);
    expect(rows[0].id).toBe(waiting.id);
    expect(rows[1]).toMatchObject({ note: "For Mint", usedBy: { name: "Mint", email: "mint@example.com" } });
  });

  it("revokes only a link that is still waiting, and a revoked link no longer signs anyone up", async () => {
    const link = await createInviteLink(db, { createdBy: adminId, now });
    expect(await revokeInviteLink(db, { id: link.id, now: later(1) })).toBe(true);
    expect(await revokeInviteLink(db, { id: link.id, now: later(1) })).toBe(false);
    expect((await listInviteLinks(db, later(1)))[0].status).toBe("revoked");

    const result = await ensureUser(db, friend, { inviteToken: link.token, adminEmail: ADMIN, now: later(2) });
    expect(result).toEqual({ ok: false, reason: "invite-invalid" });
  });

  it("can't revoke a link that was already used", async () => {
    const link = await createInviteLink(db, { createdBy: adminId, now });
    await ensureUser(db, friend, { inviteToken: link.token, adminEmail: ADMIN, now });
    expect(await revokeInviteLink(db, { id: link.id, now })).toBe(false);
  });
});

describe("Users and Usage Limits", () => {
  it("lists the Admin first and sets a Usage Limit within 0 to 500", async () => {
    const link = await createInviteLink(db, { createdBy: adminId, now });
    await ensureUser(db, friend, { inviteToken: link.token, adminEmail: ADMIN, now });

    const users = await listUsers(db);
    expect(users.map((u) => u.email)).toEqual([ADMIN, "mint@example.com"]);
    expect(users[1].usageLimit).toBe(20);

    await setUsageLimit(db, { userId: friend.id, limit: 0 });
    expect((await listUsers(db))[1].usageLimit).toBe(0);
    await expect(setUsageLimit(db, { userId: friend.id, limit: 501 })).rejects.toThrow(UsageLimitError);
    await expect(setUsageLimit(db, { userId: friend.id, limit: 2.5 })).rejects.toThrow(UsageLimitError);
    await expect(
      setUsageLimit(db, { userId: "00000000-0000-4000-8000-000000000009", limit: 10 })
    ).rejects.toThrow(UsageLimitError);
  });
});
