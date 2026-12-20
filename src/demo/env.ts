"use client";

import type { AppEnv } from "@/components/AppEnv";
import type { Db } from "@/db";
import { assistantHandlers } from "@/lib/actions/assistant";
import { browseHandlers } from "@/lib/actions/browse";
import type { ActionContext } from "@/lib/actions/context";
import { noteHandlers } from "@/lib/actions/notes";
import { studyHandlers } from "@/lib/actions/study";
import { DEMO_MAX_REQUEST_CHARS } from "@/lib/assistant/config";
import { demoModel } from "@/lib/assistant/demo-model";
import { runTurn } from "@/lib/assistant/run-turn";
import { appPaths } from "@/lib/paths";
import { changed, openDemo, type DemoDb } from "./store";

/** The demo's stand-in for the server: the same handlers, on the browser's database, for the demo User. */
function demoContext({ db, user }: DemoDb): ActionContext {
  return { db, getUser: async () => user, revalidate: changed };
}

type Handlers = Record<string, (...args: never[]) => Promise<unknown>>;

/**
 * A set of handlers whose calls wait for the demo database first, so the
 * screens get the same object before and after it has started.
 */
function lazy<H extends Handlers>(make: (ctx: ActionContext) => H): H {
  const keys = Object.keys(make({ db: null as unknown as Db, getUser: async () => null, revalidate: () => {} }));
  return Object.fromEntries(
    keys.map((key) => [
      key,
      async (...args: never[]) => {
        const handlers = make(demoContext(await openDemo()));
        return handlers[key](...args);
      },
    ])
  ) as H;
}

/**
 * The demo's AppEnv: the app's own handlers and Assistant loop run in the
 * browser against the demo database, under /demo. Only the Assistant's model
 * calls leave the browser, through the rate-limited /api/demo/assistant.
 * Pictures, Sources and Share Links need the server's storage, so they are off.
 */
export const demoEnv: AppEnv = {
  paths: appPaths("/demo"),
  study: lazy(studyHandlers),
  browse: lazy(browseHandlers),
  notes: lazy(noteHandlers),
  assistant: {
    ...lazy(assistantHandlers),
    async send(request, onEvent, signal) {
      // The proxy refuses longer User text; refusing here first spends nothing and keeps the Chat usable.
      if (request.text.length > DEMO_MAX_REQUEST_CHARS) {
        return onEvent({ type: "error", code: "demo_too_long", limit: DEMO_MAX_REQUEST_CHARS });
      }
      const { db, user } = await openDemo();
      try {
        await runTurn({ model: demoModel(), db, user, chatId: request.chatId, text: request.text, emit: onEvent, signal });
      } finally {
        changed();
      }
    },
  },
  features: { pictures: false, sources: false, sharing: false },
  demo: true,
};
