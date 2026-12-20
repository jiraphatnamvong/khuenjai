import { DEMO_VISITOR_LIMIT } from "@/lib/assistant/config";
import type { CurrentUser } from "@/lib/auth/session";

/**
 * The demo's one User, the same on the server (the app frame shows the name)
 * and in the browser's database. Its Usage Limit matches the demo
 * Assistant's per-visitor limit, which the server enforces anyway.
 */
export function demoUser({ timeZone = "Asia/Bangkok", uiLanguage = "en" }: Partial<Pick<CurrentUser, "timeZone" | "uiLanguage">> = {}): CurrentUser {
  return {
    id: "00000000-0000-4000-8000-00000000de30",
    email: "demo@khuenjai.local",
    name: "Demo",
    role: "user",
    uiLanguage,
    timeZone,
    usageLimit: DEMO_VISITOR_LIMIT,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };
}
