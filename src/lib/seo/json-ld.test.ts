import { describe, expect, it } from "vitest";
import { homeJsonLd, serializeJsonLd } from "./json-ld";

describe("homepage structured data", () => {
  it("names the site and the app, with absolute URLs", () => {
    const data = homeJsonLd("Flashcards.");
    const [site, app] = data["@graph"];
    expect(site).toMatchObject({ "@type": "WebSite", name: "KhuenJai", url: "https://khuenjai.vercel.app/" });
    expect(app).toMatchObject({ "@type": "WebApplication", description: "Flashcards.", applicationCategory: "EducationalApplication" });
  });

  it("can't be closed early by text inside it", () => {
    const json = serializeJsonLd(homeJsonLd("</script><script>alert(1)</script>"));
    expect(json).not.toContain("</script>");
    expect(JSON.parse(json)["@graph"][1].description).toBe("</script><script>alert(1)</script>");
  });
});
