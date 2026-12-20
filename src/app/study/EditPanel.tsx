"use client";

import type { Route } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import type { FieldName, NoteFields, NoteType } from "@/lib/core";
import { FieldEditor } from "../notes/FieldEditor";
import { PhotoBox } from "../notes/PhotoBox";
import type { ImageError } from "../notes/upload-image";
import type { EditableNote } from "./actions";
import s from "./study.module.css";

/** Every field of each Note Type, in the Edit screen's order (Deck and Tags stay as they are here). */
const FIELDS: Record<NoteType, FieldName[]> = {
  basic: ["front", "back"],
  basic_reversed: ["front", "back"],
  vocabulary: [
    "word",
    "part_of_speech",
    "pronunciation",
    "past_tense",
    "past_participle",
    "meaning_th",
    "meaning",
    "example",
    "collocations",
    "mnemonic",
    "image",
  ],
};
const SINGLE_LINE = new Set<FieldName>(["word", "part_of_speech", "pronunciation", "past_tense", "past_participle"]);

type Failure = "signed-out" | "not-found" | "failed" | "missing";

/**
 * Edit a Note without leaving the Study Session (DESIGN.md "Edit in the
 * Study Session"): a panel from the right on laptops, a sheet from the bottom
 * on phones, with every field of the Note. Save updates the Card on screen.
 * Ctrl+Enter saves, Esc closes; the full Edit screen is a link away for the
 * Deck, Tags and Production.
 */
export function EditPanel({
  noteId,
  fullEditorHref,
  onClose,
  onSaved,
}: {
  noteId: string;
  fullEditorHref: Route;
  onClose: () => void;
  onSaved: (note: EditableNote) => void;
}) {
  const t = useTranslations("study");
  const tn = useTranslations("note");
  const { study, notes } = useAppEnv();
  const uid = useId();
  const [note, setNote] = useState<EditableNote | null>(null);
  const [fields, setFields] = useState<NoteFields>({});
  const [error, setError] = useState<Failure | null>(null);
  const [missing, setMissing] = useState<FieldName[]>([]);
  const [imageError, setImageError] = useState<{ field: FieldName; error: ImageError } | null>(null);
  const [saving, startSaving] = useTransition();
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    study.noteForEdit(noteId)
      .then((result) => {
        if (!live) return;
        if (!result.ok) return setError(result.error);
        setNote(result.note);
        setFields(result.note.fields);
      })
      .catch(() => live && setError("failed"));
    return () => {
      live = false;
    };
  }, [noteId, study]);

  // Focus moves into the panel, and back to the Card's Edit button when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus?.();
  }, []);

  const save = () =>
    startSaving(async () => {
      if (!note) return;
      setError(null);
      // Fields only: the Deck and Tags stay exactly as they are.
      const result = await notes.saveNote({ noteId: note.id, fields }).catch(() => ({
        ok: false as const,
        error: "failed" as const,
      }));
      if (!result.ok) {
        if (result.error === "missing" && "fields" in result) setMissing(result.fields);
        const known = ["missing", "signed-out", "not-found"] as const;
        return setError((known as readonly string[]).includes(result.error) ? (result.error as Failure) : "failed");
      }
      // The Note as saved (cleaned on the server) redraws the Card.
      const fresh = await study.noteForEdit(note.id).catch(() => null);
      onSaved(fresh?.ok ? fresh.note : { ...note, fields });
      onClose();
    });

  const setField = (name: FieldName, html: string) => {
    setFields((f) => ({ ...f, [name]: html }));
    if (missing.length) setMissing((m) => m.filter((x) => x !== name && !(name === "meaning" && x === "meaning_th")));
  };

  return (
    <>
      <div className={s.editBackdrop} onClick={onClose} aria-hidden="true" />
      <aside
        ref={panel}
        className={s.editPanel}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${uid}-h`}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <header className={s.editHead}>
          <h2 id={`${uid}-h`} className={s.editTitle}>
            {tn("editTitle")}
            {note && <small>{note.deckName}</small>}
          </h2>
          <button type="button" className={s.editClose} aria-label={tn("cancel")} onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </header>

        <div className={s.editBody}>
          {!note && !error && <span className={s.waitLine} aria-label={t("loadingNote")} />}
          {note &&
            FIELDS[note.noteType].map((name, index) => {
              const labelId = `${uid}-${name}-label`;
              const isMissing = missing.includes(name);
              const onImageError = (e: ImageError) => setImageError({ field: name, error: e });
              return (
                <div key={name} className={s.editField}>
                  <span className={s.editLabel} id={labelId}>
                    {tn(`fields.${name}`)}
                  </span>
                  {name === "image" ? (
                    <PhotoBox
                      id={`${uid}-${name}`}
                      labelId={labelId}
                      value={fields[name] ?? ""}
                      labels={{
                        add: tn("photoAdd"),
                        hint: tn("photoHint"),
                        replace: tn("photoReplace"),
                        remove: tn("photoRemove"),
                        uploading: tn("uploading"),
                      }}
                      onChange={(html) => setField(name, html)}
                      onImageError={onImageError}
                    />
                  ) : (
                    <FieldEditor
                      id={`${uid}-${name}`}
                      labelId={labelId}
                      value={fields[name] ?? ""}
                      placeholder={tn(`placeholders.${name}`)}
                      multiline={!SINGLE_LINE.has(name)}
                      headline={index === 0}
                      lang={name === "meaning_th" ? "th" : undefined}
                      invalid={isMissing}
                      autoFocus={index === 0}
                      boldLabel={tn("bold")}
                      italicLabel={tn("italic")}
                      imageLabel={tn("insertImage")}
                      uploadingLabel={tn("uploading")}
                      onImageError={onImageError}
                      onChange={(html) => setField(name, html)}
                      onSubmit={save}
                    />
                  )}
                  {isMissing && (
                    <p className={s.editError}>{name === "meaning_th" ? tn("missingMeaning") : tn("missing")}</p>
                  )}
                  {imageError?.field === name && (
                    <p className={s.editError} role="alert">
                      {tn(`imageErrors.${imageError.error}`)}
                    </p>
                  )}
                </div>
              );
            })}
          {error && error !== "missing" && (
            <p className={s.editError} role="alert">
              {error === "signed-out" ? t("signedOut") : error === "not-found" ? tn("notFound") : tn("failed")}
            </p>
          )}
          <Link href={fullEditorHref} className={s.editFull}>
            {t("openFullEditor")}
            <Icon name="arrow" size={16} />
          </Link>
        </div>

        <footer className={s.editFoot}>
          <button type="button" className={s.editCancel} onClick={onClose}>
            {tn("cancel")}
          </button>
          <button type="button" className={s.editSave} disabled={!note || saving} onClick={save}>
            {saving ? tn("saving") : tn("save")}
            <kbd>Ctrl Enter</kbd>
          </button>
        </footer>
      </aside>
    </>
  );
}
