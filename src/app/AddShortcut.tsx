"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAppEnv } from "@/components/AppEnv";

/** Pressing A anywhere (outside a text field) opens Add, as in Anki. */
export function AddShortcut() {
  const router = useRouter();
  const { paths } = useAppEnv();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "a" && e.key !== "A") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      router.push(paths.newNote());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, paths]);
  return null;
}
