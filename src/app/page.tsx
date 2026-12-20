import type { Metadata } from "next";
import { Landing, landingMetadata } from "./landing/Landing";

/**
 * The public homepage, the one page search engines may index. A signed-in
 * person is sent on to /decks by the proxy before this renders, unless the
 * address is /?home ("About KhuenJai").
 */
export async function generateMetadata(): Promise<Metadata> {
  return landingMetadata();
}

export default function HomePage() {
  return <Landing />;
}
