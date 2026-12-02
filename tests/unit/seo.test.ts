import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pageMetadata } from "@/lib/seo";

describe("pageMetadata", () => {
  it("sets canonical, Open Graph and Twitter tags from one title and description", () => {
    const m = pageMetadata({ path: "/help", title: "Help · ProcureAI", description: "How it works." });
    expect(m.alternates?.canonical).toBe("/help");
    expect(m.openGraph).toMatchObject({ url: "/help", title: "Help · ProcureAI", description: "How it works.", siteName: "ProcureAI" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Help · ProcureAI" });
    expect(JSON.stringify(m.openGraph)).toContain("/opengraph-image");
  });
});

/** The public pages in app/sitemap.ts. Each must carry its own canonical and a title and description of a length search engines show in full. */
const PUBLIC_PAGES: Record<string, string> = {
  "/": "app/page.tsx",
  "/market": "app/market/page.tsx",
  "/vendors/join": "app/vendors/join/page.tsx",
  "/signup": "app/signup/page.tsx",
  "/help": "app/help/page.tsx",
  "/terms": "app/terms/page.tsx",
  "/privacy": "app/privacy/page.tsx",
  "/refunds": "app/refunds/page.tsx",
};

describe("public page metadata", () => {
  const titles = new Set<string>();
  for (const [path, file] of Object.entries(PUBLIC_PAGES)) {
    it(`${path} has a canonical, a unique 15-65 char title and a 50-160 char description`, () => {
      const src = readFileSync(file, "utf8");
      const block = /pageMetadata\(\{\s*path: "([^"]*)",\s*title: "([^"]*)",\s*description: "([^"]*)",?\s*\}\)/.exec(src);
      expect(block, `${file} should call pageMetadata`).not.toBeNull();
      const [, canonical = "", title = "", description = ""] = block!;
      expect(canonical).toBe(path);
      expect(title.length).toBeGreaterThanOrEqual(15);
      expect(title.length).toBeLessThanOrEqual(65);
      expect(description.length).toBeGreaterThanOrEqual(50);
      expect(description.length).toBeLessThanOrEqual(160);
      expect(titles.has(title), `duplicate title ${title}`).toBe(false);
      titles.add(title);
    });
  }
});
