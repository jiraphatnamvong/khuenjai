/**
 * Cleaning of Note field HTML before it is saved, from any origin (the Note
 * editor, the Assistant, Deck Package imports, Share Link copies). Allowlist
 * only: anything not listed here is removed.
 */
import sanitizeHtml from "sanitize-html";
import type { NoteFields } from "./note-types";

export const ALLOWED_FIELD_TAGS = [
  "b",
  "i",
  "u",
  "strong",
  "em",
  "br",
  "p",
  "div",
  "span",
  "ruby",
  "rt",
  "rp",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "img",
] as const;

/**
 * An image `src` we keep: an https URL, or a relative Media path such as
 * "cat.png" or "media/cat.png" (Anki stores bare file names). Rejected:
 * any other scheme (javascript:, data:, http:), protocol-relative "//host",
 * root paths "/…" and "..", which could point the browser at our own routes,
 * and backslashes, which browsers treat like "/".
 */
export function isAllowedMediaSrc(src: string | undefined): boolean {
  if (src === undefined) return false;
  const value = src.trim();
  if (value === "") return false;
  if (/^https:\/\//i.test(value)) {
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }
  if (value.includes(":") || value.includes("\\")) return false;
  if (value.startsWith("/")) return false;
  return !value.split("/").some((segment) => segment === "..");
}

const FIELD_HTML_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...ALLOWED_FIELD_TAGS],
  allowedAttributes: { img: ["src", "alt"] },
  allowedSchemes: ["https"],
  allowedSchemesByTag: { img: ["https"] },
  allowedSchemesAppliedToAttributes: ["src"],
  allowProtocolRelative: false,
  allowedStyles: {},
  disallowedTagsMode: "discard",
  // Drop the contents of these as well as the tags (the default keeps the text of removed tags).
  nonTextTags: ["script", "style", "textarea", "option", "xmp", "noscript", "title", "template", "iframe", "noembed", "noframes"],
  // An image without a safe src is removed completely.
  exclusiveFilter: (frame) => frame.tag === "img" && !isAllowedMediaSrc(frame.attribs.src),
};

/** Clean one Note field's HTML with the allowlist above. */
export function sanitizeFieldHtml(html: string): string {
  return sanitizeHtml(html, FIELD_HTML_OPTIONS);
}

/** Clean every field of a Note. */
export function sanitizeNoteFields(fields: NoteFields): NoteFields {
  return Object.fromEntries(
    Object.entries(fields).map(([name, html]) => [name, sanitizeFieldHtml(html ?? "")])
  ) as NoteFields;
}
