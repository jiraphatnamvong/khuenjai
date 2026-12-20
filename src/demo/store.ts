"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import type { PGlite } from "@electric-sql/pglite";
import type { Db } from "@/db";
import type { CurrentUser } from "@/lib/auth/session";

/**
 * The demo's database: Postgres (PGlite) running in this browser tab, with
 * the app's own migrations and sample data. One per tab, kept across page
 * changes inside /demo; a reload or Reset starts again from the sample data.
 * Nothing here ever reaches the server.
 */
export type DemoDb = { db: Db; user: CurrentUser };

let opening: Promise<DemoDb & { client: PGlite }> | null = null;
let version = 0;
const listeners = new Set<() => void>();

async function boot(uiLanguage: "th" | "en"): Promise<DemoDb & { client: PGlite }> {
  // Loaded only here, so the rest of the app never downloads the database.
  const [{ PGlite }, { drizzle }, schema, { seedDemo }, migrations] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("@/db/schema"),
    import("./seed"),
    fetch("/demo/schema.sql").then((r) => {
      if (!r.ok) throw new Error(`Demo schema: HTTP ${r.status}`);
      return r.text();
    }),
  ]);
  const client = new PGlite();
  await client.exec(migrations);
  const db = drizzle(client, { schema }) as unknown as Db;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Bangkok";
  const user = await seedDemo(db, { timeZone, uiLanguage });
  return { db, user, client };
}

/** The demo database, started on first use. */
export function openDemo(uiLanguage: "th" | "en" = "en"): Promise<DemoDb> {
  opening ??= boot(uiLanguage).catch((err) => {
    opening = null;
    throw err;
  });
  return opening;
}

/** Tells every demo screen to read again (after a change, like revalidatePath in the app). */
export function changed() {
  version++;
  listeners.forEach((l) => l());
}

/** Throws the demo's data away; the next read starts from the sample data again. */
export function resetDemo() {
  const old = opening;
  opening = null;
  void old?.then(({ client }) => client.close()).catch(() => {});
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type DemoQuery<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error" };

/**
 * Runs `read` against the demo database and again after every change. Keeps
 * showing the last result while a new one loads, so screens don't flash.
 * `deps` are what `read` uses besides the database; `live: false` reads once.
 */
export function useDemoQuery<T>(
  read: (demo: DemoDb) => Promise<T>,
  deps: readonly unknown[],
  { live = true }: { live?: boolean } = {}
): DemoQuery<T> {
  const locale = useLocale() === "th" ? "th" : "en";
  const current = useSyncExternalStore(subscribe, () => version, () => 0);
  const [state, setState] = useState<DemoQuery<T>>({ status: "loading" });
  const [first] = useState(current);
  const key = live ? current : first;
  useEffect(() => {
    let active = true;
    openDemo(locale)
      .then(read)
      .then(
        (data) => active && setState({ status: "ready", data }),
        (err) => {
          console.error("Demo read failed", err);
          if (active) setState({ status: "error" });
        }
      );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `read` is new each render; deps name what it uses
  }, [key, locale, ...deps]);
  return state;
}
