import type { Metadata } from "next";
import { DemoBar } from "./_components/DemoBar";
import { DemoEnv } from "./_components/DemoEnv";
import s from "./_components/demo.module.css";

export const metadata: Metadata = {
  // Only the demo's Home is worth a search result; its other screens are not.
  robots: { index: false, follow: true },
};

/**
 * The public demo: the app's real screens on sample data kept in the
 * visitor's browser (src/demo). No sign-in, nothing saved, nothing sent to
 * the database; the Assistant's model calls go through a rate-limited proxy.
 */
export default function DemoLayout({ children }: LayoutProps<"/demo">) {
  return (
    <div className={s.frame}>
      <DemoBar />
      <DemoEnv>{children}</DemoEnv>
    </div>
  );
}
