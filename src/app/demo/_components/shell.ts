import { demoUser } from "@/demo/user";

/** The app frame's settings for every demo screen: paths under /demo, no Settings, the demo User's name. */
export const demoShell = { base: "/demo", hidden: ["settings"], user: demoUser() } as const satisfies {
  base: string;
  hidden: readonly "settings"[];
  user: ReturnType<typeof demoUser>;
};
