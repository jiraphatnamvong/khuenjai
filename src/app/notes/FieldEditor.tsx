"use client";

import { Extension } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { fieldText } from "@/lib/core";
import s from "./note-editor.module.css";

/**
 * Tiptap wraps text in paragraphs; Note fields are stored the way Anki stores
 * them, as inline HTML with <br> between lines. An empty editor is "".
 */
export function toFieldHtml(html: string): string {
  const inline = html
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
  onChange,
  onSubmit,
}: Props) {
  // Callbacks change on every render; the editor is built once, so it reads them through refs.
  const submitRef = useRef(onSubmit);
  const changeRef = useRef(onChange);
  useEffect(() => {
    submitRef.current = onSubmit;
    changeRef.current = onChange;
  });
  const [focused, setFocused] = useState(false);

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
    content: value,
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
    },
    onUpdate: ({ editor: e }) => changeRef.current(toFieldHtml(e.getHTML())),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  });

  // aria-invalid and aria-describedby change after the editor is built.
  useEffect(() => {
    if (!editor) return;
    editor.setOptions({ editorProps: { attributes } });
  }, [editor, attributes]);

  const marks = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ bold: e?.isActive("bold") ?? false, italic: e?.isActive("italic") ?? false }),
  });

  return (
    <div className={s.box} data-focused={focused ? "" : undefined} data-invalid={invalid ? "" : undefined} data-headline={headline ? "" : undefined}>
      <EditorContent editor={editor} className={s.content} />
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
      </div>
    </div>
  );
}
