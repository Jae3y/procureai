import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BlogContractError, parsePost, readPosts, renderMarkdown, sortPosts } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/seo";

const FIXTURE = `---
title: "How to pay a vendor safely in Nigeria"
description: "Five checks to run before you send a transfer to a vendor you have not used before."
date: 2026-12-05
keyword: "pay vendor safely"
author: "Jackson"
---
Start with the account name, not the price.

## Check the name

- Compare the name on the account with the business.
- Ask for a **CAC number**.

| Check | Time |
| --- | --- |
| CAC lookup | 2 minutes |

## Frequently asked questions

### Is a CAC number enough?

No. It shows the business exists, not that it will deliver. See [our guide](/guides/check-a-vendor-before-you-pay).

### Should I pay everything first?

Not for a new vendor.

## Last words

Done.
`;

describe("blog post contract", () => {
  const post = parsePost("how-to-pay-a-vendor-safely.md", FIXTURE);

  it("reads the front matter and takes the slug from the file name", () => {
    expect(post).toMatchObject({
      slug: "how-to-pay-a-vendor-safely",
      title: "How to pay a vendor safely in Nigeria",
      description: "Five checks to run before you send a transfer to a vendor you have not used before.",
      date: "2026-12-05",
      keyword: "pay vendor safely",
      author: "Jackson",
    });
  });

  it("renders headings with ids, lists and tables", () => {
    expect(post.html).toContain('<h2 id="check-the-name">Check the name</h2>');
    expect(post.html).toContain("<li>");
    expect(post.html).toContain('<div class="blog-table"><table>');
    expect(post.html).toContain("<strong>CAC number</strong>");
  });

  it("pulls the FAQ section into question and answer pairs, ending at the next ## heading", () => {
    expect(post.faq).toEqual([
      { q: "Is a CAC number enough?", a: "No. It shows the business exists, not that it will deliver. See our guide." },
      { q: "Should I pay everything first?", a: "Not for a new vendor." },
    ]);
  });

  it("has no FAQ when the post has no such section", () => {
    expect(parsePost("short.md", "---\ntitle: T\ndate: 2026-01-02\n---\nBody.").faq).toEqual([]);
  });

  it("keeps optional fields null and takes the description from the opening text when missing", () => {
    const p = parsePost("short.md", "---\ntitle: T\ndate: 2026-01-02\n---\nBody text here.");
    expect(p).toMatchObject({ keyword: null, author: null, description: "Body text here." });
  });

  it("accepts single quotes, Windows line endings and a byte order mark", () => {
    const p = parsePost("a.md", "\uFEFF---\r\ntitle: 'It''s fine'\r\ndate: 2026-01-02\r\n---\r\nBody.\r\n");
    expect(p.title).toBe("It's fine");
  });

  it("fails with the file name and a plain reason when title or date is missing", () => {
    expect(() => parsePost("a.md", "---\ndate: 2026-01-02\n---\nBody")).toThrow(/content\/blog\/a\.md: the front matter is missing "title"/);
    expect(() => parsePost("a.md", "---\ntitle: T\n---\nBody")).toThrow(/missing "date"/);
    expect(() => parsePost("a.md", "---\ntitle: T\ndate: 2026-02-30\n---\nBody")).toThrow(/YYYY-MM-DD/);
    expect(() => parsePost("a.md", "---\ntitle: T\ndate: 5 Dec 2026\n---\nBody")).toThrow(BlogContractError);
    expect(() => parsePost("a.md", "No front matter")).toThrow(/must start with a front matter/);
    expect(() => parsePost("a.md", "---\ntitle: T\ndate: 2026-01-02\nBody")).toThrow(/never closed/);
    expect(() => parsePost("a.md", "---\ntitle: T\ndate: 2026-01-02\n---\n")).toThrow(/no body/);
    expect(() => parsePost("My Post.md", FIXTURE)).toThrow(/file name/);
  });

  it("breaks ties between same-day, same-title posts by slug", () => {
    const a = parsePost("b.md", "---\ntitle: Same\ndate: 2026-01-01\n---\nx");
    const b = parsePost("a.md", "---\ntitle: Same\ndate: 2026-01-01\n---\nx");
    expect(sortPosts([a, b]).map((p) => p.slug)).toEqual(["a", "b"]);
  });

  it("sorts newest first", () => {
    const a = parsePost("a.md", "---\ntitle: A\ndate: 2026-01-01\n---\nx");
    const b = parsePost("b.md", "---\ntitle: B\ndate: 2026-03-01\n---\nx");
    expect(sortPosts([a, b]).map((p) => p.slug)).toEqual(["b", "a"]);
  });
});

describe("blog markdown safety", () => {
  it("shows raw HTML as text instead of running it", () => {
    const { html } = renderMarkdown('Hello <script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<div onclick="x()">hi</div>');
    expect(html).not.toMatch(/<script|<img|<div onclick/i);
    expect(html).toContain("&lt;script&gt;");
  });

  it("drops javascript: and data: links and images", () => {
    const { html } = renderMarkdown("[bad](javascript:alert(1)) [data](data:text/html;base64,AAA) ![x](javascript:alert(1)) [ok](https://example.com) [here](/help)");
    expect(html).not.toMatch(/javascript:|data:text/i);
    expect(html).toContain('<a href="https://example.com" rel="noopener">ok</a>');
    expect(html).toContain('<a href="/help">here</a>');
  });

  it("refuses links that leave the site through a backslash, and off-site images", () => {
    const { html } = renderMarkdown("[x](/\\evil.example) ![pic](https://cdn.example/a.png) ![ok](/images/a.png)");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("cdn.example");
    expect(html).toContain('src="/images/a.png"');
  });

  it("copes with out-of-range character references", () => {
    const src = "---\ntitle: T\ndate: 2026-01-02\n---\n## Heading &#99999999999;\n\nBody &#xD800; text.";
    expect(() => parsePost("a.md", src)).not.toThrow();
  });

  it("never renders a second H1", () => {
    expect(renderMarkdown("# Title in body\n\ntext").html).toContain("<h2");
    expect(renderMarkdown("# Title in body\n\ntext").html).not.toContain("<h1");
  });

  it("keeps FAQ text from closing the JSON-LD script", () => {
    expect(serializeJsonLd({ a: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});

describe("readPosts", () => {
  it("treats a missing or empty folder as an empty blog", () => {
    expect(readPosts(path.join(os.tmpdir(), "procureai-no-such-blog-folder"))).toEqual([]);
    const dir = mkdtempSync(path.join(os.tmpdir(), "blog-empty-"));
    try {
      writeFileSync(path.join(dir, ".gitkeep"), "");
      expect(readPosts(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("refuses an uppercase extension instead of skipping it", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "blog-ext-"));
    try {
      writeFileSync(path.join(dir, "post.MD"), FIXTURE);
      expect(() => readPosts(dir)).toThrow(/lowercase/);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("reads every .md file and stops with the file name when one is broken", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "blog-posts-"));
    try {
      writeFileSync(path.join(dir, "good-post.md"), FIXTURE);
      expect(readPosts(dir).map((p) => p.slug)).toEqual(["good-post"]);
      writeFileSync(path.join(dir, "broken.md"), "---\ndate: 2026-01-01\n---\nBody");
      expect(() => readPosts(dir)).toThrow(/broken\.md: the front matter is missing "title"/);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
