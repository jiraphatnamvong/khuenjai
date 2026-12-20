"use client";

import { Extension } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppEnv } from "@/components/AppEnv";
import { Icon } from "@/components/Icon";
import { MEDIA_ROUTE, fieldText, mediaToDisplay, mediaToStored } from "@/lib/core";
import { imageFrom, uploadImage, type ImageError } from "./upload-image";
import s from "./note-editor.module.css";

/**
 * Tiptap wraps text in paragraphs; Note fields are stored the way Anki stores
 * them, as inline HTML with <br> between lines. An empty editor is "".
 */
export function toFieldHtml(html: string): string {
  const inline = mediaToStored(html)
    .replace(/<\/p>\s*<p>/g, "<br>")
    .replace(/^<p>/, "")
    .replace(/<\/p>$/, "");
  return fieldText(inline) === "" && !/<img\b/i.test(inline) ? "" : inline;
}

type Props = {
  id: string;
  labelId: string;
  value: string;
  placeholder?: string;
  /** Single-line fields (Word, Pronunciation…) ignore Enter. */
  multiline?: boolean;
  /** Larger type for the field that becomes the Card's headline. */
  headline?: boolean;
  lang?: string;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  boldLabel: string;
  italicLabel: string;
  /** The picture button's label; pictures can also be pasted or dropped. */
  imageLabel: string;
  uploadingLabel: string;
  onImageError: (error: ImageError) => void;
  onChange: (html: string) => void;
  onSubmit: () => void;
};

export function FieldEditor({
  id,
  labelId,
  value,
  placeholder,
  multiline = false,
  headline = false,
  lang,
  invalid,
  describedBy,
  autoFocus,
  boldLabel,
  italicLabel,
  imageLabel,
  uploadingLabel,
  onImageError,
  onChange,
  onSubmit,
}: Props) {
  // Callbacks change on every render; the editor is built once, so it reads them through refs.
  const submitRef = useRef(onSubmit);
  const changeRef = useRef(onChange);
  const imageErrorRef = useRef(onImageError);
  useEffect(() => {
    submitRef.current = onSubmit;
    changeRef.current = onChange;
    imageErrorRef.current = onImageError;
  });
  const [focused, setFocused] = useState(false);
  const [uploading, setUploading] = useState(0);
  const { notes, features } = useAppEnv();
  // The paste and drop handlers are built once with the editor, so they read this through a ref.
  const picturesRef = useRef(features.pictures);
  useEffect(() => {
    picturesRef.current = features.pictures;
  });
  const fileInput = useRef<HTMLInputElement>(null);
  // Set once the editor exists; paste and drop handlers reach it through this.
  const insertRef = useRef<(file: File) => void>(() => {});
  /** Paste or drop: a picture is uploaded and inserted; anything else is left to the editor. */
  const pasteOrDrop = (data: DataTransfer | null): boolean => {
    if (!picturesRef.current) return false;
    const file = imageFrom(data);
    if (!file) return false;
    insertRef.current(file);
    return true;
  };

  const attributes = useMemo(
    () => ({
      id,
      role: "textbox",
      "aria-labelledby": labelId,
      "aria-multiline": multiline ? "true" : "false",
      ...(invalid ? { "aria-invalid": "true" } : {}),
      ...(describedBy ? { "aria-describedby": describedBy } : {}),
      ...(lang ? { lang } : {}),
      class: s.editable,
      spellcheck: "true",
    }),
    [id, labelId, multiline, invalid, describedBy, lang]
  );

  const editor = useEditor({
    immediatelyRender: false,
    content: mediaToDisplay(value),
    autofocus: autoFocus ? "end" : false,
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        link: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        trailingNode: false,
      }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
      // Inline, so a picture sits in the field's line like Anki's <img>, not in a block of its own.
      Image.configure({ inline: true, allowBase64: false }),
      Extension.create({
        name: "kjKeys",
        priority: 1000,
        addKeyboardShortcuts() {
          return {
            "Mod-Enter": () => {
              submitRef.current();
              return true;
            },
            ...(multiline ? {} : { Enter: () => true, "Shift-Enter": () => true }),
          };
        },
      }),
    ],
    editorProps: {
      attributes,
      handlePaste: (_view, event) => pasteOrDrop(event.clipboardData),
      handleDrop: (_view, event) => pasteOrDrop((event as DragEvent).dataTransfer),
    },
    onUpdate: ({ editor: e }) => changeRef.current(toFieldHtml(e.getHTML())),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  });

  // aria-invalid and aria-describedby change after the editor is built.
  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        attributes,
        handlePaste: (_view, event) => pasteOrDrop(event.clipboardData),
        handleDrop: (_view, event) => pasteOrDrop((event as DragEvent).dataTransfer),
      },
    });
  }, [editor, attributes]);

  useEffect(() => {
    insertRef.current = async (file: File) => {
      setUploading((n) => n + 1);
      const result = await uploadImage(file, notes.uploadMedia);
      setUploading((n) => n - 1);
      if (!result.ok) return imageErrorRef.current(result.error);
      // The field may have been reset (the Note was added) while the picture uploaded.
      if (!editor || editor.isDestroyed) return;
      editor
        .chain()
        .focus()
        .setImage({ src: `${MEDIA_ROUTE}${result.fileName}` })
        .run();
    };
  }, [editor, notes]);

  const marks = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ bold: e?.isActive("bold") ?? false, italic: e?.isActive("italic") ?? false }),
  });

  return (
    <div
      className={s.box}
      aria-busy={uploading > 0 || undefined}
      data-focused={focused ? "" : undefined}
      data-invalid={invalid ? "" : undefined}
      data-headline={headline ? "" : undefined}
    >
      <EditorContent editor={editor} className={s.content} />
      {uploading > 0 && (
        <span className={s.uploading} role="status">
          <span className={s.uploadLine} aria-hidden="true" />
          {uploadingLabel}
        </span>
      )}
      {features.pictures && (
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) insertRef.current(file);
          }}
        />
      )}
      <div className={s.marks} data-visible={focused ? "" : undefined}>
        <button
          type="button"
          className={s.mark}
          aria-label={boldLabel}
          title={`${boldLabel} (Ctrl+B)`}
          aria-pressed={marks?.bold ?? false}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Icon name="bold" size={18} />
        </button>
        <button
          type="button"
          className={s.mark}
          aria-label={italicLabel}
          title={`${italicLabel} (Ctrl+I)`}
          aria-pressed={marks?.italic ?? false}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Icon name="italic" size={18} />
        </button>
        {features.pictures && (
          <button
            type="button"
            className={s.mark}
            aria-label={imageLabel}
            title={imageLabel}
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => fileInput.current?.click()}
          >
            <Icon name="image" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
