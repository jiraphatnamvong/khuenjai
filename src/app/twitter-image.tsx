import { shareImage, shareImageAlt, shareImageSize } from "@/lib/seo/share-image";

// The same picture as opengraph-image, for X's card.
export const alt = shareImageAlt;
export const size = shareImageSize;
export const contentType = "image/png";

export default function Image() {
  return shareImage();
}
