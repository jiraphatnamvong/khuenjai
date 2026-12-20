"use client";

import { useRef, useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import { MEDIA_ROUTE, isMediaFileName } from "@/lib/core";
import { imageFrom, uploadImage, type ImageError } from "./upload-image";
import s from "./note-editor.module.css";

/** The field's picture as a URL for the screen (after cleaning, only images carry a src). */
function pictureUrl(html: string): string | null {
  const src = /\bsrc="([^"]+)"/i.exec(html)?.[1];
  if (!src) return null;
  return isMediaFileName(src) ? `${MEDIA_ROUTE}${src}` : src;
}

/**
 * The Vocabulary Image field: one picture, added by tapping (camera or
 * gallery on a phone), pasting or dropping; then shown with Replace and
 * Remove. The field stores it as Anki does: `<img src="<file name>">`.
 */
export function PhotoBox({
  id,
  labelId,
  value,
  labels,
  onChange,
  onImageError,
}: {
  id: string;
  labelId: string;
  value: string;
  labels: { add: string; hint: string; replace: string; remove: string; uploading: string };
  onChange: (html: string) => void;
  onImageError: (error: ImageError) => void;
}) {
  const [busy, setBusy] = useState(false);
  const { notes, features } = useAppEnv();
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const src = pictureUrl(value);

  const take = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    const result = await uploadImage(file, notes.uploadMedia);
    setBusy(false);
    if (!result.ok) return onImageError(result.error);
    onChange(`<img src="${result.fileName}">`);
  };

  const zone = {
    onPaste: (e: React.ClipboardEvent) => {
      const file = imageFrom(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void take(file);
    },
    onDragOver: (e: React.DragEvent) => {
      if (![...e.dataTransfer.items].some((item) => item.type.startsWith("image/"))) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      const file = imageFrom(e.dataTransfer);
      setOver(false);
      if (!file) return;
      e.preventDefault();
      void take(file);
    },
  };

  // The demo stores no pictures: the field is left out there.
  if (!features.pictures) return null;

  return (
    <div className={s.photo} data-over={over ? "" : undefined} aria-busy={busy || undefined} {...zone}>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          e.target.value = "";
          void take(file);
        }}
      />
      {src ? (
        <div className={s.photoFilled}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private, signed image; next/image can't proxy it */}
          <img className={s.photoImg} src={src} alt="" />
          <div className={s.photoActions}>
            <button
              type="button"
              id={id}
              className={s.photoButton}
              aria-describedby={labelId}
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Icon name="image" size={18} />
              {busy ? labels.uploading : labels.replace}
            </button>
            <button type="button" className={s.photoButton} disabled={busy} onClick={() => onChange("")}>
              <Icon name="trash" size={18} />
              {labels.remove}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          id={id}
          className={s.photoEmpty}
          aria-labelledby={`${labelId} ${id}-add`}
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          {busy ? <span className={s.uploadLine} aria-hidden="true" /> : <Icon name="image" size={28} />}
          <span id={`${id}-add`} className={s.photoAdd}>
            {busy ? labels.uploading : labels.add}
          </span>
          <span className={s.photoHint}>{labels.hint}</span>
        </button>
      )}
    </div>
  );
}
