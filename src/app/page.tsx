import { getTranslations } from "next-intl/server";
import { Emblem } from "@/components/Emblem";
import { Sign } from "@/components/Sign";
import { requireUser } from "@/lib/auth/session";
import { getSignTranslations } from "@/lib/i18n/sign";
import s from "./home.module.css";

/** Placeholder Home until the Deck list and Study Session are built (build step 6–7). */
export default async function HomePage() {
  const user = await requireUser();
  const t = await getTranslations("home");
  const sign = await getSignTranslations("home");

  return (
    <main className={s.page}>
      <header className={s.bar}>
        <Emblem />
        <h1 className={s.title}>
          <Sign {...sign("title")} />
        </h1>
        <form action="/sign-out" method="post">
          <button type="submit" className={s.signOut}>
            {t("signOut")}
          </button>
        </form>
      </header>
      <p>{t("signedInAs", { email: user.email })}</p>
      {user.role === "admin" && <p className={s.role}>{t("admin")}</p>}
      <p className={s.soon}>{t("comingSoon")}</p>
    </main>
  );
}
