import { describe, expect, it } from "vitest";
import { isMediaFileName, mediaFileName, mediaToDisplay, mediaToStored, sniffMediaType } from "./media";

const name = "3f2a9c0b1d2e3f405162.jpg";

describe("sniffMediaType", () => {
  it("knows JPEG, PNG, GIF and WebP by their first bytes, and nothing else", () => {
    expect(sniffMediaType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMediaType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffMediaType(new TextEncoder().encode("GIF89a"))).toBe("image/gif");
    expect(sniffMediaType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffMediaType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffMediaType(new Uint8Array())).toBeNull();
  });
});

describe("media file names", () => {
  it("are the start of the SHA-256 with the type's extension", () => {
    expect(mediaFileName("3f2a9c0b1d2e3f4051627384", "image/jpeg")).toBe(name);
    expect(isMediaFileName(name)).toBe(true);
    expect(isMediaFileName("../3f2a9c0b1d2e3f405162.jpg")).toBe(false);
    expect(isMediaFileName("cat.jpg")).toBe(false);
  });
});

describe("mediaToDisplay and mediaToStored", () => {
  it("point stored names at the media route and back, leaving other images alone", () => {
    const stored = `แมว <img src="${name}" alt="cat"> <img src="https://example.com/a.png">`;
    const shown = mediaToDisplay(stored);
    expect(shown).toBe(`แมว <img src="/media/${name}" alt="cat"> <img src="https://example.com/a.png">`);
    expect(mediaToStored(`<img src="http://localhost:3000/media/${name}">`)).toBe(`<img src="${name}">`);
  });

  it("drops, on save, pictures that aren't ours (the image policy would never show them)", () => {
    const shown = `แมว <img src="/media/${name}" alt="cat"> <img src="https://example.com/a.png">`;
    expect(mediaToStored(shown)).toBe(`แมว <img src="${name}" alt="cat"> `);
    expect(mediaToStored(`<img src="/media/../secret.jpg">`)).toBe("");
  });
});
