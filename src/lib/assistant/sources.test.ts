import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { MAX_PDF_PAGES, SourceError, isOwnSourcePath, prepareImage, preparePdf, sourceBlock, sourcePlaceholder } from "./sources";

async function pdfWith(pages: number) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  return doc.save();
}

const user = "00000000-0000-4000-8000-000000000001";

describe("preparePdf", () => {
  it("counts pages and accepts up to the limit", async () => {
    const ready = await preparePdf("unit3.pdf", await pdfWith(MAX_PDF_PAGES));
    expect(ready).toMatchObject({ kind: "pdf", name: "unit3.pdf", pages: MAX_PDF_PAGES });
  });

  it("refuses a PDF over the page limit, and a file that isn't a PDF", async () => {
    await expect(preparePdf("long.pdf", await pdfWith(MAX_PDF_PAGES + 1))).rejects.toEqual(new SourceError("too_long"));
    await expect(preparePdf("fake.pdf", new TextEncoder().encode("hello"))).rejects.toEqual(new SourceError("unreadable"));
  });
});

describe("prepareImage", () => {
  it("refuses a photo over 5 MB", () => {
    expect(() => prepareImage("big.jpg", "image/jpeg", new Uint8Array(5 * 1024 * 1024 + 1))).toThrow(SourceError);
    expect(prepareImage("ok.jpg", "image/jpeg", new Uint8Array(10))).toMatchObject({ kind: "image", mediaType: "image/jpeg" });
  });
});

describe("isOwnSourcePath", () => {
  it("accepts only an uploaded PDF in the User's own folder", () => {
    expect(isOwnSourcePath(user, `${user}/0f8fad5b-d9cb-469f-a165-70867728950e.pdf`)).toBe(true);
    expect(isOwnSourcePath(user, `00000000-0000-4000-8000-000000000002/0f8fad5b-d9cb-469f-a165-70867728950e.pdf`)).toBe(false);
    expect(isOwnSourcePath(user, `${user}/../other/0f8fad5b-d9cb-469f-a165-70867728950e.pdf`)).toBe(false);
    expect(isOwnSourcePath(user, `${user}/notes.txt`)).toBe(false);
  });
});

describe("what Claude and the Chat get", () => {
  it("sends the file as a document or image block, and keeps only a note in the Chat", () => {
    expect(sourceBlock({ kind: "pdf", name: "a.pdf", pages: 2, data: "QQ==" })).toMatchObject({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: "QQ==" },
    });
    expect(sourceBlock({ kind: "image", name: "a.jpg", mediaType: "image/png", data: "QQ==" })).toMatchObject({
      type: "image",
      source: { media_type: "image/png" },
    });
    const note = sourcePlaceholder({ kind: "pdf", name: "unit3.pdf", pages: 14 });
    expect(note).toContain("unit3.pdf");
    expect(note).toContain("14 pages");
    expect(note).toContain("not kept");
  });
});
