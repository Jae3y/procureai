import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** BIMI logo: must be SVG Tiny-PS, self-contained, served at /bimi/logo.svg. */
const svg = readFileSync(new URL("../../public/bimi/logo.svg", import.meta.url), "utf8");

describe("BIMI logo (public/bimi/logo.svg)", () => {
  it("is SVG Tiny-PS 1.2 with a square viewBox and a title", () => {
    expect(svg).toContain('baseProfile="tiny-ps"');
    expect(svg).toContain('version="1.2"');
    expect(svg).toMatch(/<title>[^<]+<\/title>/);
    const m = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
    expect(m).not.toBeNull();
    expect(m![1]).toBe(m![2]);
  });

  it("has a solid background rect and no scripts, rasters, text, fonts or external references", () => {
    expect(svg).toMatch(/<rect width="\d+" height="\d+" fill="#[0-9a-fA-F]{6}"\/>/);
    for (const banned of ["<script", "<image", "<text", "<foreignObject", "<style", "font", "href", "url(", "@import", "<!DOCTYPE"]) {
      expect(svg).not.toContain(banned);
    }
  });
});
