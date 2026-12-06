import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Marked, type Token, type Tokens } from "marked";
import { snippet } from "@/lib/seo";

/**
 * The blog: one markdown file per post in content/blog/<slug>.md. The file contract is shared with two other sites
 * and with the Growth Engine, which opens pull requests that add files here, so it is fixed:
 *
 *   ---
 *   title: "How to pay a vendor safely in Nigeria"     (required)
 *   description: "Under 160 characters."                (meta description; falls back to the opening text)
 *   date: 2026-12-05                                     (required, YYYY-MM-DD)
 *   keyword: "pay vendor safely"                         (optional)
 *   author: "Jackson"                                    (optional)
 *   ---
 *   Markdown body, no H1 (the page renders the title). A "## Frequently asked questions" section whose
 *   questions are ### headings also becomes FAQPage structured data.
 *
 * A post that breaks the contract (no title, no date, a bad date, a file name that can't be a URL) is an error
 * with the file name in the message. `npm run check:blog` runs before every build, so a bad post fails the build
 * (and the pull request's preview) instead of reaching the site.
 *
 * The markdown is trusted only as much as a pull request is. Raw HTML in it is shown as text, never run; links
 * and images may only point to http(s), mailto, or a path on this site.
 */

export type BlogFaq = { q: string; a: string };

export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  /** YYYY-MM-DD, as written in the front matter. */
  date: string;
  keyword: string | null;
  author: string | null;
  /** The body as sanitised HTML. */
  html: string;
  /** Questions from the "Frequently asked questions" section, empty when there is none. */
  faq: BlogFaq[];
};

export class BlogContractError extends Error {
  override name = "BlogContractError";
}

export const BLOG_DIR = path.join(process.cwd(), "content", "blog");

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FAQ_HEADING_RE = /^frequently asked questions\??$/i;

/* ---------- Front matter ---------- */

/**
 * Reads the block between the opening and closing "---" lines. Only the contract's simple form is accepted: one
 * `key: value` per line, the value bare, "double-quoted" (JSON escapes) or 'single-quoted' ('' for a quote).
 */
export function parseFrontMatter(source: string, file: string): { data: Record<string, string>; body: string } {
  const text = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!text.startsWith("---\n")) {
    throw new BlogContractError(`${file}: the file must start with a front matter block (a line with just "---", the fields, then "---" again).`);
  }
  const end = text.indexOf("\n---", 3);
  if (end === -1 || (text[end + 4] !== undefined && text[end + 4] !== "\n")) {
    throw new BlogContractError(`${file}: the front matter block is never closed. Add a line with just "---" after the last field.`);
  }
  const data: Record<string, string> = {};
  const lines = text.slice(4, end).split("\n");
  lines.forEach((line, i) => {
    if (!line.trim() || line.trimStart().startsWith("#")) return;
    const m = /^([A-Za-z][\w-]*):\s*(.*?)\s*$/.exec(line);
    if (!m) throw new BlogContractError(`${file}: front matter line ${i + 2} is not "key: value": ${JSON.stringify(line)}`);
    const [, key = "", raw = ""] = m;
    data[key.toLowerCase()] = unquote(raw, file, key);
  });
  return { data, body: text.slice(end + 4).replace(/^\n/, "") };
}

function unquote(raw: string, file: string, key: string): string {
  if (raw.startsWith('"')) {
    try {
      const v: unknown = JSON.parse(raw);
      if (typeof v === "string") return v.trim();
    } catch {
      // Falls through to the error below.
    }
    throw new BlogContractError(`${file}: the value of "${key}" opens a double quote that is never closed properly: ${raw}`);
  }
  if (raw.startsWith("'")) {
    if (raw.length < 2 || !raw.endsWith("'")) throw new BlogContractError(`${file}: the value of "${key}" opens a single quote that is never closed: ${raw}`);
    return raw.slice(1, -1).replace(/''/g, "'").trim();
  }
  return raw.trim();
}

function validDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/* ---------- Markdown ---------- */

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}

/** The character for a numeric reference, or null when it isn't a valid code point (left as written, never thrown on). */
function codePoint(n: number): string | null {
  return Number.isInteger(n) && n >= 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : null;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (m, n: string) => codePoint(Number(n)) ?? m)
    .replace(/&#x([0-9a-f]+);/gi, (m, n: string) => codePoint(parseInt(n, 16)) ?? m)
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[n] ?? "");
}

/** Visible text of sanitised HTML: tags dropped, entities decoded, whitespace collapsed. */
export function htmlToText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+([.,;:!?)])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** A link target is kept only if it is http(s), mailto, an on-site path or an in-page anchor. */
function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^(https?:\/\/|mailto:)/i.test(h)) return h;
  // A backslash after the slash is read by browsers as "//", which would leave the site.
  if (h.startsWith("/") && !h.startsWith("//") && !h.includes("\\")) return h;
  if (h.startsWith("#")) return h;
  return null;
}

function headingId(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "section"
  );
}

/** One configured renderer per post, so heading ids stay unique within that post. */
function makeMarked(): Marked {
  const usedIds = new Map<string, number>();
  const marked = new Marked({ gfm: true, breaks: false, async: false });
  marked.use({
    renderer: {
      // Raw HTML in the markdown is shown as the text it is, never inserted into the page.
      html(token: Tokens.HTML | Tokens.Tag) {
        return escapeHtml(token.text);
      },
      heading(token: Tokens.Heading) {
        const inner = this.parser.parseInline(token.tokens);
        // The page's title is the only H1.
        const depth = Math.max(2, token.depth);
        const base = headingId(htmlToText(inner));
        const n = usedIds.get(base) ?? 0;
        usedIds.set(base, n + 1);
        const id = n === 0 ? base : `${base}-${n + 1}`;
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
      link(token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens);
        const href = safeHref(token.href);
        if (!href) return inner;
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : "";
        const external = /^https?:\/\//i.test(href) && !/^https?:\/\/(www\.)?procureai\.com\.ng(\/|$)/i.test(href);
        return `<a href="${escapeHtml(href)}"${title}${external ? ' rel="noopener"' : ""}>${inner}</a>`;
      },
      image(token: Tokens.Image) {
        // Only images on this site: the page's Content-Security-Policy blocks other hosts, which would show a broken image.
        const href = safeHref(token.href);
        if (!href || !href.startsWith("/")) return escapeHtml(token.text);
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : "";
        return `<img src="${escapeHtml(href)}" alt="${escapeHtml(token.text)}"${title} loading="lazy">`;
      },
      table(token: Tokens.Table) {
        const cell = (c: Tokens.TableCell, tag: "th" | "td") => {
          const align = c.align ? ` style="text-align:${c.align}"` : "";
          return `<${tag}${tag === "th" ? ' scope="col"' : ""}${align}>${this.parser.parseInline(c.tokens)}</${tag}>`;
        };
        const head = `<tr>${token.header.map((c) => cell(c, "th")).join("")}</tr>`;
        const rows = token.rows.map((r) => `<tr>${r.map((c) => cell(c, "td")).join("")}</tr>`).join("\n");
        // Wide tables scroll inside their own box instead of widening the page on a phone.
        return `<div class="blog-table"><table>\n<thead>${head}</thead>\n<tbody>${rows}</tbody>\n</table></div>\n`;
      },
    },
  });
  return marked;
}

/**
 * Turns the body into sanitised HTML and pulls out the FAQ: every ### heading under a "## Frequently asked
 * questions" heading is a question, and everything up to the next heading of that level or higher is its answer.
 */
export function renderMarkdown(body: string): { html: string; faq: BlogFaq[] } {
  const marked = makeMarked();
  const tokens = marked.lexer(body);
  const html = marked.parser(tokens) as string;

  const faq: BlogFaq[] = [];
  const plain = makeMarked();
  let inFaq = false;
  let current: { q: string; parts: Token[] } | null = null;
  const flush = () => {
    if (!current) return;
    const a = htmlToText(plain.parser(current.parts as Token[] & { links: Record<string, never> }) as string);
    if (current.q && a) faq.push({ q: current.q, a });
    current = null;
  };
  for (const t of tokens) {
    if (t.type === "heading") {
      const h = t as Tokens.Heading;
      if (h.depth <= 2) {
        flush();
        inFaq = FAQ_HEADING_RE.test(h.text.trim());
        continue;
      }
      if (inFaq && h.depth === 3) {
        flush();
        current = { q: htmlToText(plain.parseInline(h.text) as string), parts: [] };
        continue;
      }
    }
    if (inFaq && current && t.type !== "space") current.parts.push(t);
  }
  flush();
  return { html, faq };
}

/* ---------- Posts ---------- */

/** Parses one post file. `file` is the name used in error messages, e.g. "content/blog/my-post.md". */
export function parsePost(fileName: string, source: string, file = `content/blog/${fileName}`): BlogPost {
  const slug = fileName.replace(/\.md$/, "");
  if (!SLUG_RE.test(slug)) {
    throw new BlogContractError(
      `${file}: the file name becomes the post's address, so it may only use lowercase letters, digits and single hyphens (for example "pay-a-vendor-safely.md").`,
    );
  }
  const { data, body } = parseFrontMatter(source, file);
  const title = data.title ?? "";
  if (!title) throw new BlogContractError(`${file}: the front matter is missing "title". Add a line like: title: "How to pay a vendor safely in Nigeria"`);
  const date = data.date ?? "";
  if (!date) throw new BlogContractError(`${file}: the front matter is missing "date". Add a line like: date: 2026-12-05`);
  if (!validDate(date)) throw new BlogContractError(`${file}: "date" must be a real day written YYYY-MM-DD (for example 2026-12-05), not ${JSON.stringify(date)}.`);
  if (!body.trim()) throw new BlogContractError(`${file}: the post has no body after the front matter.`);

  const { html, faq } = renderMarkdown(body);
  const description = snippet(data.description || htmlToText(html), 160);
  return { slug, title, description, date, keyword: data.keyword || null, author: data.author || null, html, faq };
}

/** Newest first; posts on the same day by title, so the order never depends on the file system. */
export function sortPosts(posts: BlogPost[]): BlogPost[] {
  return [...posts].sort((a, b) => (a.date === b.date ? a.title.localeCompare(b.title) || (a.slug < b.slug ? -1 : 1) : a.date < b.date ? 1 : -1));
}

/** Every post in a folder (only *.md files; a missing folder is an empty blog). Throws on the first broken post. */
export function readPosts(dir: string = BLOG_DIR): BlogPost[] {
  let names: string[];
  try {
    const all = readdirSync(/* turbopackIgnore: true */ dir);
    // ".MD" would pass here but be missing from the deployed bundle (its file match is lowercase), so it is refused outright.
    const odd = all.find((n) => /.md$/i.test(n) && !n.endsWith(".md"));
    if (odd) throw new BlogContractError(`content/blog/${odd}: the file extension must be lowercase ".md".`);
    names = all.filter((n) => n.endsWith(".md"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const rel = path.relative(process.cwd(), dir).split(path.sep).join("/") || ".";
  return sortPosts(names.map((n) => parsePost(n, readFileSync(path.join(/* turbopackIgnore: true */ dir, n), "utf8"), `${rel}/${n}`)));
}

let cache: BlogPost[] | null = null;

/** The site's posts. Read once per server in production (they only change with a deploy); every time in development. */
export function allPosts(): BlogPost[] {
  if (process.env.NODE_ENV !== "production") return readPosts();
  cache ??= readPosts();
  return cache;
}

export function findPost(slug: string): BlogPost | null {
  return allPosts().find((p) => p.slug === slug) ?? null;
}

export function hasPosts(): boolean {
  return allPosts().length > 0;
}
