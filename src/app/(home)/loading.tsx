import { Skeleton } from "@/components/Skeleton";
import { AppShell } from "@/components/shell/AppShell";

/** Shown at once while the page's data loads. */
export default function Loading() {
  return (
    <AppShell current="home" user={null}>
      <Skeleton kind="home" />
    </AppShell>
  );
}
