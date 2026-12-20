import type { Metadata } from "next";
import Image from "next/image";
import { cookies } from "next/headers";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Emblem } from "@/components/Emblem";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import { LangSwitch } from "@/components/shell/LangSwitch";
import { isSessionCookie } from "@/lib/auth/cookies";
import { getSignTranslations } from "@/lib/i18n/sign";
import s from "./landing.module.css";

const OWNER_URL = "https://github.com/jiraphatnamvong";
const REPO_URL = "https://github.com/jiraphatnamvong/khuenjai";

/** Screenshots from docs/screenshots (demo account, made-up cards), copied to public/landing. */
const SHOTS = {
  home: { src: "/landing/home.png", width: 1440, height: 900 },
  assistant: { src: "/landing/assistant.png", width: 1440, height: 900 },
  /** The Chat half of assistant.png, cropped for a close-up. */
  assistantChat: { src: "/landing/assistant-chat.png", width: 592, height: 600 },
  study: { src: "/landing/study.png", width: 1440, height: 900 },
  browse: { src: "/landing/browse.png", width: 1440, height: 900 },
  phone: { src: "/landing/mobile-th.png", width: 780, height: 1688 },
} as const;

/** Tech names stay in English in both languages; what each does comes from the messages. */
const STACK = [
  { key: "next", name: "Next.js 16 · App Router" },
  { key: "ts", name: "TypeScript" },
  { key: "supabase", name: "Supabase" },
  { key: "drizzle", name: "Drizzle ORM" },
  { key: "fsrs", name: "ts-fsrs" },
  { key: "claude", name: "Claude API · tool use" },
  { key: "tests", name: "Vitest · PGlite" },
  { key: "vercel", name: "Vercel" },
] as const;

/** The public homepage is the one page that may be indexed (the root layout says noindex). */
export async function landingMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  const locale = await getLocale();
  const title = t("metaTitle");
  const description = t("metaDescription");
  const image = { url: SHOTS.assistant.src, width: SHOTS.assistant.width, height: SHOTS.assistant.height, alt: t("ogAlt") };
  return {
    title,
    description,
    alternates: { canonical: "/" },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      url: "/",
      siteName: "KhuenJai",
      title,
      description,
      locale: locale === "th" ? "th_TH" : "en_US",
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** A screenshot behind a platform-screen door (DESIGN.md "Card"): a frame in a line colour, a sign strip, a window. */
function Door({
  shot,
  label,
  alt,
  sizes,
  eager,
  className,
}: {
  shot: (typeof SHOTS)[keyof typeof SHOTS];
  label: string;
  alt: string;
  sizes: string;
  eager?: boolean;
  className?: string;
}) {
  return (
    <figure className={[s.door, className].filter(Boolean).join(" ")}>
      <figcaption className={s.strip}>{label}</figcaption>
      <div className={s.window}>
        <Image
          src={shot.src}
          width={shot.width}
          height={shot.height}
          alt={alt}
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
        />
      </div>
    </figure>
  );
}

/** What a signed-out visitor sees at /: what KhuenJai is, a way in, and how it's built. */
export async function Landing() {
  const t = await getTranslations("landing");
  // Only reached signed in through /?home ("About KhuenJai"). A cookie check is
  // enough here: it only picks which link the top bar shows.
  const signedIn = (await cookies()).getAll().some((c) => isSessionCookie(c.name));
  const sign = await getSignTranslations("landing");
  const name = sign("name");
  const laptopSizes = "(min-width: 1180px) 620px, (min-width: 960px) 55vw, calc(100vw - 32px)";
  const stationSizes = "(min-width: 1180px) 600px, (min-width: 960px) 52vw, calc(100vw - 88px)";

  return (
    <div className={s.page}>
      <a className={s.skip} href="#main">
        {t("skip")}
      </a>

      <header className={s.top}>
        <span className={s.brand}>
          <Emblem size={30} />
          <span className={s.wordmark}>
            <b lang="th">ขึ้นใจ</b>
            <small lang="en">KhuenJai</small>
          </span>
        </span>
        <nav className={s.topNav} aria-label={t("top")}>
          <LangSwitch label={t("language")} />
          {signedIn ? (
            <Link href="/decks" className={s.topSignIn}>
              {t("openApp")}
            </Link>
          ) : (
            <Link href="/sign-in" className={s.topSignIn}>
              {t("signIn")}
            </Link>
          )}
        </nav>
      </header>

      <main id="main" className={s.main}>
        <section className={s.hero} aria-labelledby="hero-h">
          <div className={s.heroText}>
            <p className={s.meaning}>
              <span>{t.rich("meaning", { th: (chunks) => <span lang="th">{chunks}</span> })}</span>
            </p>
            <h1 id="hero-h" className={s.name}>
              <Emblem size={64} />
              <span className={s.nameSign}>
                <span className={s.namePrimary}>{name.primary}</span>
                <span className={s.nameSecondary} lang={name.otherLocale}>
                  {name.secondary}
                </span>
              </span>
            </h1>
            <p className={s.pitch}>{t("pitch")}</p>
            <p className={s.lead}>{t("lead")}</p>

            <div className={s.actions}>
              <div className={s.action}>
                <Link href="/demo" className={s.primary}>
                  {t("tryDemo")}
                  <Icon name="arrow" />
                </Link>
                <span className={s.actionNote}>{t("demoNote")}</span>
              </div>
              <div className={s.action}>
                <Link href="/sign-in" className={s.secondary}>
                  {t("signIn")}
                </Link>
                <span className={s.actionNote}>{t("inviteOnly")}</span>
              </div>
            </div>
            <a className={s.source} href={REPO_URL}>
              <Icon name="doc" size={18} />
              {t("sourceCode")}
              <span className={s.sourcePath} lang="en">
                github.com/jiraphatnamvong/khuenjai
              </span>
            </a>
          </div>

          <Door
            shot={SHOTS.assistant}
            label={t("heroStrip")}
            alt={t("heroAlt")}
            sizes={laptopSizes}
            eager
            className={s.heroDoor}
          />
        </section>

        <section className={s.route} aria-labelledby="features-h">
          <h2 id="features-h" className={s.sectionTitle}>
            <Sign {...sign("featuresTitle")} />
          </h2>

          <ol className={s.stations}>
            <li className={s.station} style={{ "--line": "var(--line-kj)" } as React.CSSProperties}>
              <span className={s.badge} aria-hidden="true">
                AS
              </span>
              <div className={s.stationText}>
                <h3 className={s.stationTitle}>{t("features.assistant.title")}</h3>
                <p>{t("features.assistant.body")}</p>
                <ul className={s.points}>
                  <li>{t("features.assistant.p1")}</li>
                  <li>{t("features.assistant.p2")}</li>
                  <li>{t("features.assistant.p3")}</li>
                </ul>
              </div>
              <Door
                shot={SHOTS.assistantChat}
                label={t("features.assistant.strip")}
                alt={t("features.assistant.alt")}
                sizes="(min-width: 960px) 520px, calc(100vw - 88px)"
                className={s.chatDoor}
              />
            </li>

            <li className={s.station} style={{ "--line": "var(--line-green)" } as React.CSSProperties}>
              <span className={s.badge} aria-hidden="true">
                ST
              </span>
              <div className={s.stationText}>
                <h3 className={s.stationTitle}>{t("features.study.title")}</h3>
                <p>{t("features.study.body")}</p>
                <ul className={s.points}>
                  <li>{t("features.study.p1")}</li>
                  <li>{t("features.study.p2")}</li>
                  <li>{t("features.study.p3")}</li>
                </ul>
              </div>
              <Door
                shot={SHOTS.study}
                label={t("features.study.strip")}
                alt={t("features.study.alt")}
                sizes={stationSizes}
              />
            </li>

            <li className={s.station} style={{ "--line": "var(--line-purple)" } as React.CSSProperties}>
              <span className={s.badge} aria-hidden="true">
                BR
              </span>
              <div className={s.stationText}>
                <h3 className={s.stationTitle}>{t("features.browse.title")}</h3>
                <p>{t("features.browse.body")}</p>
                <ul className={s.points}>
                  <li>{t("features.browse.p1")}</li>
                  <li>{t("features.browse.p2")}</li>
                </ul>
              </div>
              <Door
                shot={SHOTS.browse}
                label={t("features.browse.strip")}
                alt={t("features.browse.alt")}
                sizes={stationSizes}
              />
            </li>

            <li className={s.station} style={{ "--line": "var(--line-pink)" } as React.CSSProperties}>
              <span className={s.badge} aria-hidden="true">
                กข
              </span>
              <div className={s.stationText}>
                <h3 className={s.stationTitle}>{t("features.script.title")}</h3>
                <p>{t("features.script.body")}</p>
              </div>
              <ul className={s.samples} aria-label={t("features.script.samples")}>
                <li className={s.sample}>
                  <span className={s.sampleStrip}>{t("features.script.th")}</span>
                  <span className={s.sampleWindow}>
                    <span className={s.sampleFront} lang="th">
                      ขึ้นใจ
                    </span>
                    <span className={s.sampleBack} lang="en">
                      to know by heart
                    </span>
                  </span>
                </li>
                <li className={s.sample}>
                  <span className={s.sampleStrip}>{t("features.script.ja")}</span>
                  <span className={s.sampleWindow}>
                    <span className={s.sampleFront} lang="ja">
                      猫
                    </span>
                    <span className={s.sampleBack}>
                      <span lang="ja">ねこ</span> · {t("features.script.cat")}
                    </span>
                  </span>
                </li>
                <li className={s.sample}>
                  <span className={s.sampleStrip}>{t("features.script.zh")}</span>
                  <span className={s.sampleWindow}>
                    <span className={s.sampleFront} lang="zh">
                      学习
                    </span>
                    <span className={s.sampleBack}>
                      <span lang="zh-Latn">xuéxí</span> · {t("features.script.toStudy")}
                    </span>
                  </span>
                </li>
              </ul>
            </li>

            <li className={s.station} style={{ "--line": "var(--line-orange)" } as React.CSSProperties}>
              <span className={s.badge} aria-hidden="true">
                PH
              </span>
              <div className={s.stationText}>
                <h3 className={s.stationTitle}>{t("features.devices.title")}</h3>
                <p>{t("features.devices.body")}</p>
              </div>
              <div className={s.devices}>
                <Door
                  shot={SHOTS.home}
                  label={t("features.devices.laptopStrip")}
                  alt={t("features.devices.laptopAlt")}
                  sizes={stationSizes}
                  className={s.laptopDoor}
                />
                <Door
                  shot={SHOTS.phone}
                  label={t("features.devices.strip")}
                  alt={t("features.devices.alt")}
                  sizes="(min-width: 960px) 190px, 30vw"
                  className={s.phoneDoor}
                />
              </div>
            </li>
          </ol>
          <p className={s.shotsNote}>{t("screenshotsNote")}</p>
        </section>

        <section className={s.built} aria-labelledby="built-h">
          <h2 id="built-h" className={s.builtTitle}>
            <Sign {...sign("builtTitle")} />
          </h2>
          <p className={s.builtLead}>{t("builtLead")}</p>
          <dl className={s.stack}>
            {STACK.map((item) => (
              <div key={item.key} className={s.stackRow}>
                <dt lang="en">{item.name}</dt>
                <dd>{t(`built.${item.key}`)}</dd>
              </div>
            ))}
          </dl>
          <a className={s.readme} href={`${REPO_URL}#readme`}>
            {t("readme")}
            <Icon name="arrow" size={18} />
          </a>
        </section>
      </main>

      <footer className={s.footer} lang="en">
        <p>
          Built by <a href={OWNER_URL}>jiraphatnamvong</a> · <a href={REPO_URL}>Source code on GitHub</a> ·{" "}
          <a href={`${REPO_URL}/blob/main/LICENSE`}>MIT license</a>
        </p>
      </footer>
    </div>
  );
}
