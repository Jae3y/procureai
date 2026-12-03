import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HomePage } from "@/components/home-page";

// The page uses Next's router hook, which only works inside a running app.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined }) }));

/** Visible text of the homepage as a visitor would get it from the server, with tags and entities stripped. */
function homepageText(): string {
  const html = renderToStaticMarkup(createElement(HomePage, { signedIn: false, examples: [] }));
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

describe("homepage payment wording (rendered)", () => {
  const text = homepageText();

  it("shows the two-stage payment where buyers first look", () => {
    expect(text).toContain("a first part to start, the rest on delivery");
    expect(text).toContain("Paid in two stages, the last on delivery");
  });

  it("never claims all the money is held until delivery, or that 70% always remains", () => {
    expect(text).not.toMatch(/money (is )?held until delivery|remaining 70%|releases it only as the work is delivered/i);
  });

  it("tells a buyer what to do if a vendor claims delivery that didn't happen", () => {
    expect(text).toMatch(/report a problem during the review period/i);
  });
});
