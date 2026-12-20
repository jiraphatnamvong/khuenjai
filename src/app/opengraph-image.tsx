import { shareImage, shareImageAlt, shareImageSize } from "@/lib/seo/share-image";

// The shared picture for every page without its own (src/lib/seo/share-image.tsx).
export const alt = shareImageAlt;
export const size = shareImageSize;
export const contentType = "image/png";

export default function Image() {
  return shareImage();
}
