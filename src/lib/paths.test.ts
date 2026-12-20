import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { appPaths, chatFromPath, chatFromSegments } from "./paths";

const APP_DIR = join(__dirname, "..", "app");
const ID = "0b8e0d52-6f7c-4d0e-9a35-0f5f3f1b9c11";

/** Every page in src/app as a pattern for its URL, the way the App Router reads folders. */
function pagePatterns(): RegExp[] {
  const pages = readdirSync(APP_DIR, { recursive: true, encoding: "utf8" }).filter((f) => /(^|[\\/])page\.tsx$/.test(f));
  return pages.map((file) => {
    const segments = relative(".", file).split(sep).slice(0, -1);
    const pattern = segments
      .filter((seg) => !/^\(.*\)$/.test(seg)) // route groups add nothing to the URL
      .map((seg) => {
        if (/^\[\[\.\.\..+\]\]$/.test(seg)) return "(?:/[^/]+)*";
        if (/^\[\.\.\..+\]$/.test(seg)) return "(?:/[^/]+)+";
        if (/^\[.+\]$/.test(seg)) return "/[^/]+";
        return `/${seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
      })
      .join("");
    return new RegExp(`^${pattern || "/"}$`);
  });
}

const isPage = (path: string) => {
  const { pathname } = new URL(path, "http://x.invalid");
  return pagePatterns().some((p) => p.test(pathname));
};

describe("appPaths", () => {
  it.each(["", "/demo"])("builds only paths that are real pages (base %j)", (base) => {
    const paths = appPaths(base);
    const all = [
      paths.home(),
      paths.study(ID),
      paths.browse(),
      paths.browse({ q: "deck:English", sort: "due", n: 500 }),
      paths.assistant(),
      paths.assistant(ID),
      paths.assistant("new"),
      paths.newNote(),
      paths.note(ID, paths.browse()),
      paths.signIn(paths.study(ID)),
      paths.about(),
    ];
    // The demo has no Settings page (AppShell hides it there).
    if (!base) all.push(paths.settings());
    for (const path of all) expect(isPage(path), path).toBe(true);
  });

  it("puts the app's pages where the routing plan says", () => {
    const app = appPaths();
    expect(app.home()).toBe("/decks");
    expect(app.study(ID)).toBe(`/decks/${ID}/study`);
    expect(app.assistant(ID)).toBe(`/assistant/${ID}`);
    expect(app.assistant("new")).toBe("/assistant/new");
    expect(app.signIn(`/decks/${ID}/study`)).toBe(`/sign-in?next=%2Fdecks%2F${ID}%2Fstudy`);
    expect(appPaths("/demo").home()).toBe("/demo");
    expect(appPaths("/demo").study(ID)).toBe(`/demo/decks/${ID}/study`);
  });

  it("knows a page that does not exist", () => {
    expect(isPage("/study/" + ID)).toBe(false);
    expect(isPage("/decks/" + ID)).toBe(false);
  });
});

describe("chatFromSegments and chatFromPath", () => {
  it("reads the latest, new, or one Chat; anything else is a 404", () => {
    expect(chatFromSegments(undefined)).toBeNull();
    expect(chatFromSegments([])).toBeNull();
    expect(chatFromSegments(["new"])).toBe("new");
    expect(chatFromSegments([ID])).toBe(ID);
    expect(chatFromSegments(["nope"])).toBeUndefined();
    expect(chatFromSegments([ID, "x"])).toBeUndefined();
  });

  it("reads the same from a pathname, under the demo too", () => {
    expect(chatFromPath("/assistant")).toBeNull();
    expect(chatFromPath(`/assistant/${ID}`)).toBe(ID);
    expect(chatFromPath("/demo/assistant/new", "/demo")).toBe("new");
    expect(chatFromPath("/assistantx")).toBeUndefined();
    expect(chatFromPath("/browse")).toBeUndefined();
  });
});
