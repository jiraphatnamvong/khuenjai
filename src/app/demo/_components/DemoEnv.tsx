"use client";

import { AppEnvProvider } from "@/components/AppEnv";
import { demoEnv } from "@/demo/env";

/** Gives every screen under /demo the demo's actions and paths. */
export function DemoEnv({ children }: { children: React.ReactNode }) {
  return <AppEnvProvider value={demoEnv}>{children}</AppEnvProvider>;
}
