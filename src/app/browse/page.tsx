import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Sign } from "@/components/Sign";
import { AppShell } from "@/components/shell/AppShell";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { browseNotes, browseSidebar } from "@/lib/data/browse";
import { getSignTranslations } from "@/lib/i18n/sign";
import { BrowseView } from "./BrowseView";
import { browseParams } from "./params";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("browse");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/** Browse: every Note, searched in Anki's syntax, with the Decks and Tags to manage beside it. */
export default async function BrowsePage({ searchParams }: PageProps<"/browse">) {
  const user = await requireUser();
  const params = await searchParams;
  const { q, sort, n } = browseParams(params);

  const db = getDb();
  const [{ total, rows }, sidebar] = await Promise.all([
    browseNotes(db, { userId: user.id, query: q, sort, limit: n, timeZone: user.timeZone }),
    browseSidebar(db, user.id),
  ]);
  const sign = await getSignTranslations("browse");

  return (
    <AppShell current="browse" user={user}>
      <BrowseView
        heading={<Sign {...sign("title")} />}
        q={q}
        sort={sort}
        n={n}
        total={total}
        rows={rows}
        decks={sidebar.decks}
        tags={sidebar.tags}
      />
    </AppShell>
  );
}
