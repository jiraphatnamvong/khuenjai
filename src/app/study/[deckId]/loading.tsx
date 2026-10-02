import { Skeleton } from "@/components/Skeleton";

/** Shown at once while the Study Session's Cards load. */
export default function Loading() {
  return <Skeleton kind="card" />;
}
