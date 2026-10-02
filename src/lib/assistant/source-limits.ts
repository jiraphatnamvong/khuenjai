/** Source limits shared by the browser and the server (no server-only imports here). */

/** Longest PDF the Assistant reads in one request (about $0.25 on Sonnet 5.5). */
export const MAX_PDF_PAGES = 30;
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
/** Photos are resized in the browser to this long side, as Claude recommends for images. */
export const IMAGE_LONG_SIDE = 1568;
/** Guards the request; a resized photo is far smaller. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Above this a PDF goes through the private bucket instead of the request body (Vercel's 4.5 MB limit). */
export const INLINE_PDF_BYTES = 3 * 1024 * 1024;

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
