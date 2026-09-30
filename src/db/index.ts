import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { serverEnv } from "@/lib/env";
import * as schema from "./schema";

/** Any Drizzle Postgres database with our schema: the real one, or PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as { kjSql?: postgres.Sql };

let instance: Db | undefined;

/**
 * The app's database. Supabase's pooler runs in transaction mode, which does
 * not support prepared statements, hence `prepare: false`. In development the
 * connection is kept on globalThis so hot reloads don't open new ones.
 */
export function getDb(): Db {
  if (!instance) {
    const sql = globalForDb.kjSql ?? postgres(serverEnv().DATABASE_URL, { prepare: false });
    if (process.env.NODE_ENV !== "production") globalForDb.kjSql = sql;
    instance = drizzle(sql, { schema }) as unknown as Db;
  }
  return instance;
}

export { schema };
