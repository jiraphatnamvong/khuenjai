import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { media, users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { MAX_MEDIA_BYTES } from "@/lib/core";
import type { MediaStore } from "@/lib/media/storage";
import { MediaError, mediaUrl, saveMedia } from "./media";

const ploy = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const png = (extra: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, extra]);

let db: Db;
let puts: string[];
const store: MediaStore = {
  put: async (path) => {
    puts.push(path);
  },
  signedUrl: async (path) => `https://storage.example/${path}?token=t`,
  copy: async () => {},
};

beforeEach(async () => {
  ({ db } = await createTestDb());
  puts = [];
  await db.insert(users).values([
    { id: ploy, email: "ploy@example.com" },
    { id: other, email: "other@example.com" },
  ]);
});

describe("saveMedia", () => {
  it("stores a picture once per User, named by its hash, under the User's folder", async () => {
    const first = await saveMedia(db, store, { userId: ploy, bytes: png(1) });
    const again = await saveMedia(db, store, { userId: ploy, bytes: png(1) });
    expect(first.fileName).toMatch(/^[0-9a-f]{20}\.png$/);
    expect(again).toEqual(first);
    expect(puts).toEqual([`${ploy}/${first.fileName}`]);
    expect(await db.select().from(media)).toHaveLength(1);
  });

  it("refuses what isn't an image by its bytes, and anything over the limit", async () => {
    await expect(saveMedia(db, store, { userId: ploy, bytes: new TextEncoder().encode("<svg/>") })).rejects.toEqual(
      new MediaError("not_image")
    );
    await expect(
      saveMedia(db, store, { userId: ploy, bytes: new Uint8Array(MAX_MEDIA_BYTES + 1).fill(0xff) })
    ).rejects.toEqual(new MediaError("too_large"));
    expect(puts).toEqual([]);
  });
});

describe("mediaUrl", () => {
  it("signs only the User's own images", async () => {
    const { fileName } = await saveMedia(db, store, { userId: ploy, bytes: png(2) });
    expect(await mediaUrl(db, store, { userId: ploy, fileName })).toBe(`https://storage.example/${ploy}/${fileName}?token=t`);
    expect(await mediaUrl(db, store, { userId: other, fileName })).toBeNull();
    expect(await mediaUrl(db, store, { userId: ploy, fileName: "../x.png" })).toBeNull();
  });
});
