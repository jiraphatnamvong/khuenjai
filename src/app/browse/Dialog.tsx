"use client";

import { useEffect, useId, useRef } from "react";
import { Icon } from "@/components/Icon";
import s from "./browse.module.css";

/**
 * A modal dialog: centred on a laptop, a sheet from the bottom on a phone.
 * Escape, ✕ or a press on the dimmed page closes it, and focus goes back to
 * `returnFocus()` (the ⋯ button it came from). With a fine pointer the first
 * field takes focus; on a phone nothing does, so the keyboard stays down.
 */
export function Dialog({
  title,
  closeLabel,
  onClose,
  returnFocus,
  children,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const back = useRef(returnFocus);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    if (window.matchMedia("(pointer: fine)").matches) dialog.querySelector<HTMLElement>("input")?.focus();
    else dialog.focus();
    const to = back.current;
    return () => to()?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby={titleId}
      tabIndex={-1}
      // However it closes (Escape included), the editor state follows.
      onClose={onClose}
      // A press on the backdrop lands on the <dialog> itself; its content fills the box.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={s.dialogBox}>
        <header className={s.dialogHead}>
          <h2 id={titleId} className={s.dialogTitle}>
            {title}
          </h2>
          <button type="button" className={s.dialogClose} aria-label={closeLabel} onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
