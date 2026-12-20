import type { Route } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Sign } from "@/components/Sign";
import s from "./notes.module.css";

/** The Add / Edit Note top bar: Close on the left, the stacked-sign title beside it. */
export function NoteTopBar({
  title,
  closeHref,
  closeLabel,
}: {
  title: { primary: string; secondary: string; otherLocale: string };
  closeHref: Route;
  closeLabel: string;
}) {
  return (
    <header className={s.bar}>
      <Link href={closeHref} className={s.close} aria-label={closeLabel}>
        <Icon name="close" size={22} />
      </Link>
      <h1 className={s.title}>
        <Sign {...title} />
      </h1>
    </header>
  );
}
