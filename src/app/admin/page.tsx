import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import { AppShell } from "@/components/shell/AppShell";
import { getDb } from "@/db";
import { INVITE_NOTE_MAX } from "@/lib/auth/invites";
import { requireAdmin } from "@/lib/auth/session";
import { USAGE_LIMIT_MAX, listInviteLinks, listUsers } from "@/lib/data/admin";
import { getSignTranslations } from "@/lib/i18n/sign";
import { InvitesPanel, UsersPanel } from "./AdminPanels";
import s from "./admin.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/** The Admin page: Invite Links and each User's Usage Limit. Everyone else gets a 404 (ADR 0005). */
export default async function AdminPage() {
  const admin = await requireAdmin();
  const db = getDb();
  const [invites, users] = await Promise.all([listInviteLinks(db), listUsers(db)]);
  const t = await getTranslations("admin");
  const sign = await getSignTranslations("admin");

  return (
    <AppShell current="settings" user={admin}>
      <div className={s.page}>
        <Link href="/settings" className={s.back}>
          <Icon name="arrow" size={18} className={s.backIcon} />
          {t("back")}
        </Link>
        <h1 className={s.title}>
          <Sign {...sign("title")} />
        </h1>
        <InvitesPanel invites={invites} noteMax={INVITE_NOTE_MAX} />
        <UsersPanel users={users} max={USAGE_LIMIT_MAX} />
      </div>
    </AppShell>
  );
}
