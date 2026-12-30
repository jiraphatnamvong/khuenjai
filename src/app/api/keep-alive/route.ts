import { createHash, timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { reviewLogs, users } from "@/db/schema";

const HEADERS = { "Cache-Control": "no-store" };
const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * GET /api/keep-alive: called by Vercel Cron (vercel.json) so that Supabase's
 * free plan sees database activity and doesn't pause the project after a week
 * without use. It only reads, so a run that is missed or repeated is harmless.
 * Vercel sends CRON_SECRET as a bearer token; anyone else gets a 401. A failed
 * query is left to throw: the 500 shows up in Vercel's logs.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("keep-alive: CRON_SECRET is not set, so the database was not queried. See .env.example.");
    return Response.json({ ok: false }, { status: 503, headers: HEADERS });
  }
  // Compared as hashes, which have equal lengths, in constant time.
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return Response.json({ ok: false }, { status: 401, headers: HEADERS });
  }

  const db = getDb();
  await db.$count(users);
  await db.$count(reviewLogs);
  return Response.json({ ok: true }, { headers: HEADERS });
}
