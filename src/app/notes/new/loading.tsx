import { Skeleton } from "@/components/Skeleton";

/** Shown at once while the Note and its Decks load. */
export default function Loading() {
  return <Skeleton kind="form" />;
}
