import { describe, expect, it } from "vitest";
import { isAllowedMediaSrc, sanitizeFieldHtml, sanitizeNoteFields } from "./sanitize";

describe("sanitizeFieldHtml", () => {
  it("keeps allowed formatting", () => {
    const html = "<p><b>bold</b> <i>i</i> <u>u</u> <strong>s</strong> <em>e</em><br>x<sub>2</sub>y<sup>3</sup></p>";
    expect(sanitizeFieldHtml(html)).toBe(html.replace("<br>", "<br />"));
    expect(sanitizeFieldHtml("<div><span>a</span></div><ul><li>1</li></ul><ol><li>2</li></ol>")).toBe(
      "<div><span>a</span></div><ul><li>1</li></ul><ol><li>2</li></ol>",
    );
  });

  it("keeps ruby (furigana) intact", () => {
    const html = "<ruby>漢<rp>(</rp><rt>かん</rt><rp>)</rp>字<rt>じ</rt></ruby>を<b>読む</b>";
    expect(sanitizeFieldHtml(html)).toBe(html);
  });

  it("passes Thai text through unchanged", () => {
    const thai = "แมว <b>หมา</b> ภาษาไทยมีวรรณยุกต์ ่ ้ ๊ ๋ และสระ ำ ิ ี ึ ื ุ ู";
    expect(sanitizeFieldHtml(thai)).toBe(thai);
  });

  it("blocks XSS attempts", () => {
    const attack = [
      "<script>alert(1)</script>",
      '<img src="x.png" onerror="alert(1)">',
      '<a href="javascript:alert(1)">click</a>',
      '<p onclick="alert(1)" style="color:red" class="x" id="y">hi</p>',
      "<style>body{display:none}</style>",
      '<iframe src="https://evil.example"></iframe>',
      '<svg onload="alert(1)"><circle/></svg>',
      '<img src="javascript:alert(1)">',
      '<img src="data:image/svg+xml;base64,PHN2Zz4=">',
      "<!-- comment -->",
    ].join("");
    const clean = sanitizeFieldHtml(attack);
    expect(clean).toBe('<img src="x.png" />click<p>hi</p>');
    for (const bad of ["script", "onerror", "onclick", "javascript:", "style", "iframe", "svg", "data:", "<!--"]) {
      expect(clean).not.toContain(bad);
    }
  });

  it("strips every attribute except img src and alt", () => {
    expect(sanitizeFieldHtml('<img src="cat.png" alt="แมว" width="10" title="t">')).toBe(
      '<img src="cat.png" alt="แมว" />',
    );
    expect(sanitizeFieldHtml('<span style="color:red" data-x="1">a</span>')).toBe("<span>a</span>");
  });

  it("keeps images with https or relative Media paths, and drops the rest", () => {
    expect(sanitizeFieldHtml('<img src="https://example.com/a.png">')).toBe('<img src="https://example.com/a.png" />');
    expect(sanitizeFieldHtml('<img src="media/cat 1.png">')).toBe('<img src="media/cat 1.png" />');
    for (const src of ["http://example.com/a.png", "//example.com/a.png", "/api/logout", "../secret.png", "", "JaVaScRiPt:alert(1)"]) {
      expect(sanitizeFieldHtml(`a<img src="${src}">b`), src).toBe("ab");
    }
    expect(sanitizeFieldHtml("a<img>b")).toBe("ab");
  });

  it("removes other tags but keeps their text", () => {
    expect(sanitizeFieldHtml("<h1>Title</h1><table><tr><td>cell</td></tr></table>")).toBe("Titlecell");
  });

  it("keeps escaped text escaped", () => {
    expect(sanitizeFieldHtml("1 &lt; 2 &amp; &lt;script&gt;")).toBe("1 &lt; 2 &amp; &lt;script&gt;");
  });
});

describe("sanitizeNoteFields", () => {
  it("cleans both fields", () => {
    expect(sanitizeNoteFields({ front: "<b>cat</b><script>x</script>", back: "แมว" })).toEqual({
      front: "<b>cat</b>",
      back: "แมว",
    });
  });
});

describe("isAllowedMediaSrc", () => {
  it("accepts https and relative paths only", () => {
    expect(isAllowedMediaSrc("https://cdn.example.com/x.jpg")).toBe(true);
    expect(isAllowedMediaSrc("paste-1234.jpg")).toBe(true);
    expect(isAllowedMediaSrc("รูป.png")).toBe(true);
    for (const bad of [undefined, "", "  ", "http://x/y.png", "data:image/png;base64,AA", "//x/y.png", "/y.png", "a/../y.png", "a\\y.png", "vbscript:x"]) {
      expect(isAllowedMediaSrc(bad), String(bad)).toBe(false);
    }
  });
});
