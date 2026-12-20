import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import { AppShell } from "@/components/shell/AppShell";
import { LangSwitch } from "@/components/shell/LangSwitch";
import { requireUser } from "@/lib/auth/session";
import { getSignTranslations } from "@/lib/i18n/sign";
import s from "./settings.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/** Settings, for now: the menu language and the account, with sign-out. The Admin page comes next. */
export default async function SettingsPage() {
  const user = await requireUser();
  const t = await getTranslations("settings");
  const shell = await getTranslations("shell");
  const sign = await getSignTranslations("settings");

  return (
    <AppShell current="settings" user={user}>
      <div className={s.page}>
        <h1 className={s.title}>
          <Sign {...sign("title")} />
        </h1>

        <section className={s.group} aria-labelledby="lang-h">
          <h2 id="lang-h" className={s.heading}>
            {t("language")}
          </h2>
          <div className={s.row}>
            <p className={s.help}>{t("languageHelp")}</p>
            <LangSwitch label={shell("language")} />
          </div>
        </section>

        {/* The homepage, which "/" skips once signed in (docs/routing-plan.md, decision 2). */}
        <Link href="/?home" className={s.adminLink}>
          <span>
            <b>{t("about")}</b>
            <small>{t("aboutHelp")}</small>
          </span>
          <Icon name="arrow" size={20} />
        </Link>

        {user.role === "admin" && (
          <Link href="/admin" className={s.adminLink}>
            <span>
              <b>{t("admin")}</b>
              <small>{t("adminHelp")}</small>
            </span>
            <Icon name="arrow" size={20} />
          </Link>
        )}

        <section className={s.group} aria-labelledby="account-h">
          <h2 id="account-h" className={s.heading}>
            {t("account")}
          </h2>
          <div className={s.row}>
            <p className={s.who}>
              {user.name && <b>{user.name}</b>}
              <span>{user.email}</span>
            </p>
            <form action="/sign-out" method="post">
              <button type="submit" className={s.signOut}>
                <Icon name="signOut" size={18} />
                {t("signOut")}
              </button>
            </form>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
