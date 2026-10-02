import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Sign } from "@/components/Sign";
import { AppShell } from "@/components/shell/AppShell";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { BROWSE_PAGE_SIZE, BROWSE_SORTS, MAX_BULK_NOTES, browseNotes, browseSidebar, type BrowseSort } from "@/lib/data/browse";
import { getSignTranslations } from "@/lib/i18n/sign";
import { BrowseView } from "./BrowseView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("browse");
  return { title: `${t("title")} · ขึ้นใจ` };
}

/** Browse: every Note, searched in Anki's syntax, with the Decks and Tags to manage beside it. */
export default async function BrowsePage({ searchParams }: PageProps<"/browse">) {
  const user = await requireUser();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 500) : "";
  const sort: BrowseSort = (BROWSE_SORTS as readonly string[]).includes(String(params.sort))
    ? (params.sort as BrowseSort)
    : "added";
  // How many rows are shown: whole pages only, so "Show more" survives a reload.
  const pages = Math.max(1, Math.trunc(Number(params.n) / BROWSE_PAGE_SIZE) || 1);
  const n = Math.min(pages * BROWSE_PAGE_SIZE, MAX_BULK_NOTES);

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
