import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { inviteLinks, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { createInviteLink, ensureUser, hashInviteToken, newInviteToken } from "./invites";

const ADMIN = "ploy@example.com";
const now = new Date("2026-10-01T03:00:00Z");
const person = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  email: `friend${n}@example.com`,
  name: `Friend ${n}`,
});

let db: Db;
let adminId: string;

beforeEach(async () => {
  ({ db } = await createTestDb());
  const admin = await ensureUser(
    db,
    { id: "00000000-0000-4000-8000-0000000000aa", email: "Ploy@Example.com" },
    { adminEmail: ADMIN, now }
  );
  if (!admin.ok) throw new Error("admin bootstrap failed");
  adminId = admin.user.id;
});

describe("invite tokens", () => {
  it("stores only a hash, and the hash is stable", () => {
    const { token, tokenHash } = newInviteToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash).toBe(hashInviteToken(token));
    expect(tokenHash).not.toContain(token);
  });
});

describe("ensureUser", () => {
  it("makes the ADMIN_EMAIL person the Admin without an Invite Link, matching email case-insensitively", async () => {
    const [admin] = await db.select().from(users).where(eq(users.id, adminId));
    expect(admin.role).toBe("admin");
    expect(admin.email).toBe("ploy@example.com");
    expect(admin.usageLimit).toBe(20);
    expect(admin.timeZone).toBe("Asia/Bangkok");
  });

  it("lets an existing User sign in again without an Invite Link", async () => {
    const again = await ensureUser(db, { id: adminId, email: ADMIN }, { adminEmail: ADMIN, now });
    expect(again).toMatchObject({ ok: true, created: false });
  });

  it("refuses a new person with no Invite Link", async () => {
    expect(await ensureUser(db, person(1), { adminEmail: ADMIN, now })).toEqual({
      ok: false,
      reason: "invite-required",
    });
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it("refuses a token that was never issued", async () => {
    const result = await ensureUser(db, person(1), { inviteToken: "nope", adminEmail: ADMIN, now });
    expect(result).toEqual({ ok: false, reason: "invite-invalid" });
  });

  it("turns a valid Invite Link into a User and marks the link used", async () => {
    const { token } = await createInviteLink(db, { createdBy: adminId, now });
    const result = await ensureUser(db, person(1), { inviteToken: token, adminEmail: ADMIN, now });
    expect(result).toMatchObject({ ok: true, created: true, user: { role: "user", email: "friend1@example.com" } });

    const [link] = await db.select().from(inviteLinks);
    expect(link.usedBy).toBe(person(1).id);
    expect(link.usedAt).toEqual(now);
  });

  it("lets each Invite Link work only once", async () => {
    const { token } = await createInviteLink(db, { createdBy: adminId, now });
    await ensureUser(db, person(1), { inviteToken: token, adminEmail: ADMIN, now });
    const second = await ensureUser(db, person(2), { inviteToken: token, adminEmail: ADMIN, now });
    expect(second).toEqual({ ok: false, reason: "invite-used" });
    expect(await db.select().from(users)).toHaveLength(2);
  });

  it("refuses an Invite Link after 7 days", async () => {
    const { token, expiresAt } = await createInviteLink(db, { createdBy: adminId, now });
    expect(expiresAt.toISOString()).toBe("2026-10-08T03:00:00.000Z");
    const late = await ensureUser(db, person(1), { inviteToken: token, adminEmail: ADMIN, now: expiresAt });
    expect(late).toEqual({ ok: false, reason: "invite-expired" });
  });
});
