"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { formatTerm } from "@/lib/core";
import { ShareLinkError, copySharedDeck } from "@/lib/data/share";
import { appPaths } from "@/lib/paths";
import { supabaseMediaStore } from "@/lib/media/storage";

// Like the other actions: check the User here and never redirect.

export type CopyResult =
  | { ok: true; deckId: string; deckName: string; noteCount: number; browse: Route }
  | { ok: false; error: "signed-out" | "off" | "failed" };

/** Adds the User's own copy of the Deck behind a Share Link; returns where to find it. */
export async function copySharedDeckAction(token: string): Promise<CopyResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signed-out" };
  if (!z.string().max(64).safeParse(token).success) return { ok: false, error: "off" };
  try {
    const { deckId, fullName, noteCount } = await copySharedDeck(getDb(), supabaseMediaStore, {
      token,
      userId: user.id,
    });
    revalidatePath("/decks");
    revalidatePath("/browse");
    return {
      ok: true,
      deckId,
      deckName: fullName,
      noteCount,
      browse: appPaths().browse({ q: formatTerm("deck", fullName) }),
    };
  } catch (error) {
    if (error instanceof ShareLinkError) return { ok: false, error: "off" };
    console.error(error);
    return { ok: false, error: "failed" };
  }
}
