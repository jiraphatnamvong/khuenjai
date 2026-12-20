import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Built once: the demo's in-browser database runs the same migrations as
 * Supabase. Browsers revalidate it on every visit (a cheap 304), so a deploy
 * with a new migration never meets an old cached copy.
 */
export const dynamic = "force-static";

export async function GET() {
  const dir = path.join(process.cwd(), "drizzle");
  const journal = JSON.parse(await readFile(path.join(dir, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  const parts = await Promise.all(journal.entries.map((e) => readFile(path.join(dir, `${e.tag}.sql`), "utf8")));
  const sql = parts.join("\n").replaceAll("--> statement-breakpoint", "");
  return new Response(sql, {
    headers: { "Content-Type": "application/sql; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" },
  });
}
