/**
 * Media (images in Note fields). A field stores an image the way Anki does,
 * by bare file name: `<img src="3f2a9c….jpg">`. The name is the start of the
 * image's SHA-256, so the same picture is stored once per User. On screen the
 * name is served from `/media/<name>`, which checks the User and redirects to
 * a short-lived signed URL of the private bucket.
 */

/** Pictures are shrunk to this long side in the browser before upload (GIFs are kept as they are). */
export const MEDIA_LONG_SIDE = 1600;
/** The most one stored image may weigh. */
export const MAX_MEDIA_BYTES = 2 * 1024 * 1024;

export const MEDIA_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;
export type MediaType = keyof typeof MEDIA_TYPES;

const NAME = /^[0-9a-f]{20}\.(?:jpg|png|webp|gif)$/;

/** Whether a src is one of our stored images (a bare hashed file name). */
export function isMediaFileName(name: string): boolean {
  return NAME.test(name);
}

export function mediaFileName(sha256Hex: string, type: MediaType): string {
  return `${sha256Hex.slice(0, 20)}.${MEDIA_TYPES[type]}`;
}

/** The image type from the file's first bytes; the browser's claimed type is never trusted. */
export function sniffMediaType(bytes: Uint8Array): MediaType | null {
  const at = (i: number, ...values: number[]) => values.every((v, j) => bytes[i + j] === v);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x47, 0x49, 0x46, 0x38) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

export const MEDIA_ROUTE = "/media/";

/** Field HTML → HTML for the screen: stored image names point at the media route. */
export function mediaToDisplay(html: string): string {
  return html.replace(/(<img\b[^>]*?\bsrc=")([^"]+)(")/gi, (all, start: string, src: string, end: string) =>
    isMediaFileName(src) ? `${start}${MEDIA_ROUTE}${src}${end}` : all
  );
}

/**
 * HTML from the editor → field HTML: media route URLs (relative or absolute)
 * back to bare names. Any other picture (pasted from a website) is dropped:
 * the image policy would never show it, so saving it would only save a
 * broken image.
 */
export function mediaToStored(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = /\bsrc="([^"]+)"/i.exec(tag)?.[1] ?? "";
    const name = /^(?:https?:\/\/[^/]+)?\/media\/([^/?#"]+)$/.exec(src)?.[1] ?? src;
    return isMediaFileName(name) ? tag.replace(`src="${src}"`, `src="${name}"`) : "";
  });
}
