import { describe, expect, it } from "vitest";
import { fillSign } from "./fill-sign";

describe("fillSign", () => {
  it("fills both languages and keeps unknown placeholders", () => {
    const label = { primary: "Study {deck}", secondary: "เรียน {deck} {other}", otherLocale: "th" };
    expect(fillSign(label, { deck: "English" })).toEqual({
      primary: "Study English",
      secondary: "เรียน English {other}",
      otherLocale: "th",
    });
  });
});
