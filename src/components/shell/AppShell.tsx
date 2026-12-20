import type { Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Emblem } from "@/components/Emblem";
import { Icon, type IconName } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import type { CurrentUser } from "@/lib/auth/session";
import { getSignTranslations } from "@/lib/i18n/sign";
import { appPaths, type AppPaths } from "@/lib/paths";
import { LangSwitch } from "./LangSwitch";
import s from "./AppShell.module.css";

export type Section = "home" | "browse" | "assistant" | "settings";

/** An entry without an href shows as a sign that is not open yet ("Coming soon"). */
const nav = (paths: AppPaths): { key: Section; icon: IconName; href?: Route }[] => [
  { key: "home", icon: "home", href: paths.home() },
  { key: "browse", icon: "browse", href: paths.browse() },
  { key: "assistant", icon: "assistant", href: paths.assistant() },
  { key: "settings", icon: "settings", href: paths.settings() },
];

function Brand({ href }: { href: Route }) {
  return (
    <Link href={href} className={s.brand}>
      <Emblem size={30} />
      <span className={s.brandName}>
        <b lang="th">ขึ้นใจ</b>
        <small lang="en">KhuenJai</small>
      </span>
    </Link>
  );
}

/**
 * The app frame (DESIGN.md Layout). Phones: sticky top bar, content, a
 * four-entry tab bar, and an optional dock (the Study button) above it.
 * From 1024px: a 248px station-sign rail on the left instead.
 */
export async function AppShell({
  current,
  user,
  dock,
  panel,
  railExtra,
  base = "",
  hidden = [],
  children,
}: {
  current: Section;
  /** null while a page is loading (its skeleton): the account shows as a blank placeholder. */
  user: CurrentUser | null;
  dock?: React.ReactNode;
  /** The Assistant panel: a third column on laptops; on phones it replaces the top bar and content. */
  panel?: React.ReactNode;
  /** Laptop only: more under the rail's menu, e.g. the Assistant's Chats (as in Claude's sidebar). */
  railExtra?: React.ReactNode;
  /** Path prefix: "" in the app, "/demo" in the demo (src/lib/paths.ts). */
  base?: string;
  /** Menu entries left out (the demo has no Settings). */
  hidden?: readonly Section[];
  children: React.ReactNode;
}) {
  const t = await getTranslations("shell");
  const sign = await getSignTranslations("shell");
  const paths = appPaths(base);
  const NAV = nav(paths).filter((item) => !hidden.includes(item.key));
  const initial = user ? (user.name ?? user.email).trim().charAt(0).toLocaleUpperCase() : "";

  return (
    <div className={s.app} data-panel={panel ? "" : undefined}>
      <header className={s.topbar}>
        <Brand href={paths.home()} />
        <Link href={paths.newNote()} className={s.add}>
          <Icon name="plus" size={20} />
          {t("add")}
        </Link>
        <LangSwitch label={t("language")} />
      </header>

      <aside className={s.rail}>
        <Brand href={paths.home()} />
        <Link href={paths.newNote()} className={s.railAdd}>
          <Icon name="plus" size={20} />
          <span>{t("add")}</span>
          <kbd>A</kbd>
        </Link>
        <nav className={s.railNav} aria-label={t("menu")}>
          {NAV.map(({ key, icon, href }) =>
            href ? (
              <Link key={key} href={href} className={s.railItem} aria-current={key === current ? "page" : undefined}>
                <Icon name={icon} size={22} />
                <Sign {...sign(key)} />
              </Link>
            ) : (
              <span key={key} className={s.railItem} aria-disabled="true" title={t("soon")}>
                <Icon name={icon} size={22} />
                <Sign {...sign(key)} />
                <small className={s.soon}>{t("soon")}</small>
              </span>
            )
          )}
        </nav>
        {railExtra && <div className={s.railExtra}>{railExtra}</div>}
        <div className={s.railFoot}>
          <LangSwitch label={t("language")} className={s.railLang} />
          <span className={s.avatar} aria-hidden="true">
            {initial}
          </span>
          {user && (
            <span className={s.who}>
              {user.name ?? user.email}
              {user.name && <small>{user.email}</small>}
            </span>
          )}
        </div>
      </aside>

      <main className={s.main}>{children}</main>

      {panel}

      {dock && <div className={s.dock}>{dock}</div>}

      <nav className={s.tabbar} aria-label={t("menu")}>
        {NAV.map(({ key, icon, href }) =>
          href ? (
            <Link key={key} href={href} className={s.tab} aria-current={key === current ? "page" : undefined}>
              <Icon name={icon} size={22} />
              <span>{t(key)}</span>
            </Link>
          ) : (
            <span key={key} className={s.tab} aria-disabled="true" title={t("soon")}>
              <Icon name={icon} size={22} />
              <span>{t(key)}</span>
            </span>
          )
        )}
      </nav>
    </div>
  );
}
