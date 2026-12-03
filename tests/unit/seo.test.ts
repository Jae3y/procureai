import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { articleJsonLd, lagosDateTime, marketMetadata, organizationJsonLd, pageMetadata, productJsonLd, serializeJsonLd, snippet } from "@/lib/seo";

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

describe("structured data", () => {
  it("escapes seller text so it can't close the JSON-LD script block", () => {
    const out = serializeJsonLd(productJsonLd({ path: "/market/x", name: "</script><script>alert(1)</script>", description: "", category: "Food and drinks", sellerName: "S", sellerPath: "/sellers/s", priceKobo: null }));
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });

  it("states the price exactly in naira and leaves the offer out when the price is on request", () => {
    const base = { path: "/market/x", name: "Cement", description: "50kg bag", category: "Building materials", sellerName: "S", sellerPath: "/sellers/s" };
    const priced = productJsonLd({ ...base, priceKobo: 1234505n }) as { offers: { price: string; priceCurrency: string } };
    expect(priced.offers).toMatchObject({ price: "12345.05", priceCurrency: "NGN" });
    expect(productJsonLd({ ...base, priceKobo: null })).not.toHaveProperty("offers");
  });

  it("never claims ratings or reviews (there are no completed sales to base them on)", () => {
    const all = JSON.stringify([organizationJsonLd(), productJsonLd({ path: "/m", name: "n", description: "d", category: "c", sellerName: "s", sellerPath: "/s", priceKobo: 100n })]);
    expect(all).not.toMatch(/aggregateRating|"review"/);
  });
});

describe("snippet", () => {
  it("keeps short text and cuts long text on a word boundary", () => {
    expect(snippet("  Short   text ")).toBe("Short text");
    const s = snippet("word ".repeat(60));
    expect(s.length).toBeLessThanOrEqual(155);
    expect(s.endsWith("…")).toBe(true);
    expect(s).not.toMatch(/wor…$/);
  });
});

describe("robots.txt", () => {
  it("lets crawlers reach the seller sign-up page and product photos, and nothing else under /api", async () => {
    const { default: robots } = await import("@/app/robots");
    const rules = robots().rules as { allow: string[]; disallow: string[] };
    // Longest matching rule wins (Google, Bing): "/vendors/" must outrank "/vendor".
    const decide = (path: string) => {
      const hits = [...rules.allow.map((p) => ({ p, ok: true })), ...rules.disallow.map((p) => ({ p, ok: false }))].filter(({ p }) =>
        new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}`).test(path),
      );
      hits.sort((a, b) => b.p.length - a.p.length || Number(b.ok) - Number(a.ok));
      return hits[0]?.ok ?? true;
    };
    expect(decide("/vendors/join")).toBe(true);
    expect(decide("/vendor")).toBe(false);
    expect(decide("/api/market/listings/abc123/photo")).toBe(true);
    expect(decide("/api/market/listings/abc123/request")).toBe(false);
    expect(decide("/account")).toBe(false);
  });
});

describe("marketMetadata", () => {
  const cats = ["Building materials", "Food and drinks"];
  it("indexes the plain marketplace and categories, each with its own canonical", () => {
    expect(marketMetadata({}, cats)).toMatchObject({ alternates: { canonical: "/market" }, title: "Marketplace · ProcureAI" });
    expect(marketMetadata({}, cats).robots).toBeUndefined();
    const c = marketMetadata({ category: "Building materials", page: "2" }, cats);
    expect(c.alternates?.canonical).toBe("/market?category=Building+materials&page=2");
    expect(c.title).toBe("Building materials from Nigerian sellers · ProcureAI · page 2");
    expect(c.robots).toBeUndefined();
  });
  it("keeps text and city searches out of the index but lets crawlers follow their links", () => {
    expect(marketMetadata({ q: "cement" }, cats).robots).toEqual({ index: false, follow: true });
    expect(marketMetadata({ city: "Calabar", category: "Food and drinks" }, cats).robots).toEqual({ index: false, follow: true });
  });
  it("ignores unknown categories, and descriptions fit a search snippet without naming the payment provider", () => {
    expect(marketMetadata({ category: "Made up" }, cats).alternates?.canonical).toBe("/market");
    for (const m of [marketMetadata({}, cats), ...cats.map((category) => marketMetadata({ category }, cats))]) {
      const d = String(m.description);
      expect(d.length).toBeGreaterThanOrEqual(50);
      expect(d.length).toBeLessThanOrEqual(160);
      expect(d).not.toMatch(/kora/i);
    }
  });
});

describe("articleJsonLd", () => {
  it("gives Google full date-times and a named author and publisher on the page itself", () => {
    const a = articleJsonLd({ path: "/guides/x", headline: "H", description: "D", datePublished: "2026-12-02", dateModified: "2026-12-05" }) as Record<string, Record<string, unknown> | string>;
    expect(a.datePublished).toBe("2026-12-02T09:00:00+01:00");
    expect(a.dateModified).toBe("2026-12-05T09:00:00+01:00");
    expect(a.author).toMatchObject({ "@type": "Organization", name: "ProcureAI", url: "https://procureai.com.ng" });
    expect(a.publisher).toMatchObject({ name: "ProcureAI", logo: { url: "https://procureai.com.ng/apple-icon", width: 180, height: 180 } });
  });

  it("adds Lagos time to timestamps without a zone and leaves zoned ones alone", () => {
    expect(lagosDateTime("2026-12-02T15:30")).toBe("2026-12-02T15:30:00+01:00");
    expect(lagosDateTime("2026-12-02T15:30:45")).toBe("2026-12-02T15:30:45+01:00");
    expect(lagosDateTime("2026-12-02T15:30:00Z")).toBe("2026-12-02T15:30:00Z");
    expect(lagosDateTime("2026-12-02T15:30:00+01:00")).toBe("2026-12-02T15:30:00+01:00");
  });
});

describe("site-wide defaults", () => {
  /** The one sentence about payment that the description and the share image must both carry. */
  const PAYMENT_CLAIM = "a first part to start, the rest on delivery";

  it("the fallback description fits a search snippet and states the two-stage payment", () => {
    const src = readFileSync("app/layout.tsx", "utf8");
    const description = /description: "([^"]*)"/.exec(src)?.[1] ?? "";
    expect(description.length).toBeGreaterThanOrEqual(50);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toContain(PAYMENT_CLAIM);
    expect(description).not.toMatch(/held until delivery|money until delivery|paid before they start/i);
  });

  it("the share image states the same payment claim as the description", () => {
    const src = readFileSync("app/opengraph-image.tsx", "utf8");
    expect(src).toContain(PAYMENT_CLAIM);
    expect(src).not.toMatch(/held until delivery|money until delivery|paid before they start/i);
  });

  it("the homepage describes payment the same way: two stages, never 'held until delivery'", () => {
    const src = readFileSync("components/home-page.tsx", "utf8");
    expect(src).not.toMatch(/money (is )?held until delivery|remaining 70%/i);
    expect(src).toContain(PAYMENT_CLAIM);
  });

  it("ships a real favicon.ico holding exactly the 16, 32 and 48 pixel icons", () => {
    const ico = readFileSync("app/favicon.ico");
    expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    const count = ico.readUInt16LE(4);
    // Directory entries start at byte 6, 16 bytes each; the first byte of an entry is its width (0 means 256).
    const widths = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256).sort((a, b) => a - b);
    expect(widths).toEqual([16, 32, 48]);
  });
});
