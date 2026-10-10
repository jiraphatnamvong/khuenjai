import { PGlite, type Transaction } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./index";
import * as schema from "./schema";

/**
 * The real database (Drizzle over postgres-js) can't send a JS Date written
 * straight into a sql`` template; it fails with "Failed query". PGlite would
 * accept one, so the test database refuses it the same way. A Date bound to a
 * column is turned into a string by Drizzle first and is fine.
 */
function refuseDateParams(query: PGlite["query"]): PGlite["query"] {
  return ((text: string, params?: unknown[], options?: unknown) => {
    if (params?.some((p) => p instanceof Date)) {
      throw new Error(`Failed query: a Date was passed into raw SQL; use .toISOString(). Query: ${text}`);
    }
    return query(text, params, options as never);
  }) as PGlite["query"];
}

/**
 * A fresh in-memory Postgres (PGlite) with every migration in ./drizzle
 * applied, for tests. Each call is fully isolated.
 */
export async function createTestDb(): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite();
  client.query = refuseDateParams(client.query.bind(client));
  const transaction = client.transaction.bind(client);
  client.transaction = (<T>(fn: (tx: Transaction) => Promise<T>) =>
    transaction((tx) => {
      tx.query = refuseDateParams(tx.query.bind(tx));
      return fn(tx);
    })) as PGlite["transaction"];
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db: db as unknown as Db, client };
}
