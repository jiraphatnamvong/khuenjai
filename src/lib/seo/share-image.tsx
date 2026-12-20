import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * The picture link previews show (LinkedIn, Discord, LINE, X…) for every page
 * that doesn't set its own: the name and what it is on the left, the
 * Assistant screenshot on the right, at the 1.91:1 size those sites crop to.
 * English only: the image renderer's bundled font has no Thai glyphs.
 */
export const shareImageSize = { width: 1200, height: 630 };
export const shareImageAlt = "KhuenJai: Anki-style flashcards with an AI Assistant that writes the cards";

const INK = "#14171c";
const INK_2 = "#444c56";
const GROUND = "#eef1f3";
const BLUE = "#2f5fd6";
const RULE = "#d5dbe0";

export async function shareImage() {
  const shot = await readFile(join(process.cwd(), "public/landing/assistant.png"));
  const src = `data:image/png;base64,${shot.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: GROUND, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 520, padding: "0 0 0 72px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <svg width="64" height="64" viewBox="0 0 32 32">
              <circle cx="16" cy="8.2" r="6" fill={BLUE} />
              <circle cx="23.4" cy="13.6" r="6" fill={BLUE} />
              <circle cx="20.6" cy="22.3" r="6" fill={BLUE} />
              <circle cx="11.4" cy="22.3" r="6" fill={BLUE} />
              <circle cx="8.6" cy="13.6" r="6" fill={BLUE} />
              <circle cx="16" cy="16" r="4.2" fill="#fff" />
              <circle cx="16" cy="16" r="2.4" fill="#ffc629" />
            </svg>
            <div style={{ fontSize: 64, fontWeight: 700, color: INK, letterSpacing: -1 }}>KhuenJai</div>
          </div>
          <div style={{ marginTop: 28, fontSize: 40, lineHeight: 1.2, fontWeight: 700, color: INK }}>
            Anki-style flashcards with an AI Assistant
          </div>
          <div style={{ marginTop: 20, fontSize: 26, lineHeight: 1.35, color: INK_2 }}>
            Give it a topic, a PDF or a photo; it writes the cards. FSRS schedules your reviews.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", marginTop: 32, gap: 10, fontSize: 19, color: INK_2 }}>
            {["Next.js", "Supabase", "Claude API", "Thai & English"].map((tag) => (
              <div
                key={tag}
                style={{ display: "flex", padding: "5px 13px", border: `2px solid ${RULE}`, borderRadius: 999, whiteSpace: "nowrap" }}
              >
                {tag}
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", flex: 1 }}>
          {/* Bleeds off the right edge, like a window onto the app. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG, not a page */}
          <img
            src={src}
            width={800}
            height={500}
            alt=""
            style={{ borderRadius: 14, border: `2px solid ${RULE}`, boxShadow: "0 12px 40px rgba(20,23,28,0.18)" }}
          />
        </div>
      </div>
    ),
    shareImageSize
  );
}
