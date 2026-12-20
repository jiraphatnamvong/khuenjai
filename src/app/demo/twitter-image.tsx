import { shareImage, shareImageAlt, shareImageSize } from "@/lib/seo/share-image";

// /demo sets its own Open Graph tags, which replace the picture it would inherit, so it needs its own route.
export const alt = shareImageAlt;
export const size = shareImageSize;
export const contentType = "image/png";

export default function Image() {
  return shareImage();
}
