import type { Route } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Emblem } from "@/components/Emblem";
import { Sign } from "@/components/Sign";
import { safeReturnPath } from "@/lib/auth/cookies";
import { getCurrentUser } from "@/lib/auth/session";
import { getSignTranslations } from "@/lib/i18n/sign";
import { sendMagicLink, signInWithGoogle } from "./actions";
import s from "./sign-in.module.css";

const ERRORS = [
  "invite-required",
  "invite-invalid",
  "invite-used",
  "invite-expired",
  "link-invalid",
  "email-invalid",
  "send-failed",
] as const;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** ?next= is where to go after signing in: set by the proxy for a private page, or by a Share Link. */
export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const next = safeReturnPath(one("next"), "");
  if (await getCurrentUser()) redirect((next || "/decks") as Route);
  const error = ERRORS.find((e) => e === one("error"));
  const sent = one("sent");

  const t = await getTranslations("signIn");
  const sign = await getSignTranslations("signIn");

  return (
    <main className={s.page}>
      <section className={s.panel} aria-labelledby="sign-in-title">
        <div className={s.brand}>
          <Emblem size={36} />
          <span className={s.wordmark}>
            <b lang="th">ขึ้นใจ</b>
            <small lang="en">KhuenJai</small>
          </span>
        </div>

        <h1 id="sign-in-title" className={s.title}>
          <Sign {...sign("title")} />
        </h1>
        <p className={s.lead}>{t("lead")}</p>

        {one("invited") && !error && <p className={s.note}>{t("invited")}</p>}
        {error && (
          <p className={s.error} role="alert">
            {t(`errors.${error}`)}
          </p>
        )}

        {sent ? (
          <p className={s.note} role="status">
            {t("sent", { email: sent })}
          </p>
        ) : (
          <>
            <form action={signInWithGoogle}>
              {next && <input type="hidden" name="next" value={next} />}
              <button type="submit" className={s.primary}>
                {t("google")}
              </button>
            </form>

            <p className={s.or}>
              <span>{t("or")}</span>
            </p>

            <form action={sendMagicLink} className={s.emailForm}>
              {next && <input type="hidden" name="next" value={next} />}
              <label className={s.field}>
                <span>{t("emailLabel")}</span>
                <input type="email" name="email" required autoComplete="email" inputMode="email" />
              </label>
              <button type="submit" className={s.secondary}>
                {t("sendLink")}
              </button>
            </form>
          </>
        )}

        <p className={s.foot}>{t("inviteOnly")}</p>
      </section>
    </main>
  );
}
