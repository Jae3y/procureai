import type { Metadata } from "next";
import { COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/legal";

/** The one public address. Canonical links and og:url resolve against it (it is also the root layout's metadataBase). */
export const SITE_URL = "https://procureai.com.ng";

/** The share picture app/opengraph-image.tsx draws (1200x630). */
const SHARE_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: "ProcureAI: buy from vendors you don't know yet, without the gamble" };

/**
 * Metadata for a public page: its title and description, a canonical link to its clean path (no query string, so
 * filtered or tracked copies of a page point search engines at one address), and matching Open Graph and Twitter
 * tags. Next replaces a parent's openGraph/twitter objects wholesale rather than merging them, so every field the
 * layout set is repeated here, and the image app/opengraph-image.tsx draws is named explicitly (a page that sets its
 * own openGraph no longer inherits that file's og:image).
 *
 * `image` replaces the share picture (a product page shares its own photo). `noindex` keeps a page out of search
 * results while still letting crawlers follow its links (used for internal search results).
 */
export function pageMetadata({
  path,
  title,
  description,
  image,
  noindex,
}: {
  path: string;
  title: string;
  description: string;
  image?: { url: string; alt: string };
  noindex?: boolean;
}): Metadata {
  const images = image ? [image] : [SHARE_IMAGE];
  return {
    title,
    description,
    // A noindex page names no canonical: the two together tell search engines contradictory things.
    ...(noindex ? { robots: { index: false, follow: true } } : { alternates: { canonical: path } }),
    openGraph: { type: "website", siteName: "ProcureAI", locale: "en_NG", url: path, title, description, images },
    twitter: { card: "summary_large_image", title, description, images: [images[0]!.url] },
  };
}

/**
 * The marketplace's metadata for a given URL. The plain marketplace and each category are landing pages worth
 * indexing, each with its own canonical (page 2 and later included, as search engines recommend for paged lists).
 * A text or city search is an internal search result: kept out of the index, its links still followed. Unknown
 * categories fall back to the plain marketplace's canonical, so made-up URLs don't become pages of their own.
 */
export function marketMetadata(p: { q?: string; category?: string; city?: string; page?: string }, categories: readonly string[]): Metadata {
  const category = p.category && categories.includes(p.category) ? p.category : undefined;
  const page = Number(p.page) > 1 ? Math.floor(Number(p.page)) : undefined;
  const qs = new URLSearchParams();
  if (category) qs.set("category", category);
  if (page) qs.set("page", String(page));
  const path = qs.size ? `/market?${qs.toString()}` : "/market";
  const base = category ? `${category} from Nigerian sellers · ProcureAI` : "Marketplace · ProcureAI";
  const lead = category ? `${category} listed by Nigerian sellers, with prices and photos.` : "Browse what Nigerian sellers offer, with prices and photos.";
  return pageMetadata({
    path,
    title: page ? `${base} · page ${page}` : base,
    description: `${lead} Every seller is checked before they can be paid, and payment is released in stages.`,
    noindex: Boolean(p.q?.trim() || p.city?.trim()),
  });
}

/** Trims text to a search-snippet length on a word boundary, so descriptions built from seller text never cut mid-word. */
export function snippet(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:·-]+$/, "")}…`;
}

export function absoluteUrl(path: string): string {
  return path.startsWith("http") ? path : `${SITE_URL}${path}`;
}

/* ---------- Structured data (schema.org JSON-LD) ----------
 * Only facts the page itself shows. No ratings, reviews or addresses: ProcureAI has no completed sales to review
 * yet, and the registered address is not published. */

type JsonLd = Record<string, unknown>;

const ORG_ID = `${SITE_URL}/#organization`;
/** app/apple-icon.tsx: a 180x180 PNG of the mark (Google wants logos of at least 112x112). */
const LOGO_URL = `${SITE_URL}/apple-icon`;
const SITE_ID = `${SITE_URL}/#website`;

export function organizationJsonLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: "ProcureAI",
    legalName: COMPANY_NAME,
    url: SITE_URL,
    logo: LOGO_URL,
    email: SUPPORT_EMAIL,
    areaServed: { "@type": "Country", name: "Nigeria" },
    contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: SUPPORT_EMAIL, areaServed: "NG", availableLanguage: "en" },
  };
}

export function websiteJsonLd(): JsonLd {
  return { "@context": "https://schema.org", "@type": "WebSite", "@id": SITE_ID, name: "ProcureAI", url: SITE_URL, inLanguage: "en-NG", publisher: { "@id": ORG_ID } };
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: absoluteUrl(it.path) })),
  };
}

/** A marketplace product. The offer is included only when the seller set a price ("price on request" has none). */
export function productJsonLd(p: {
  path: string;
  name: string;
  description: string;
  category: string;
  image?: string;
  sellerName: string;
  sellerPath: string;
  priceKobo: bigint | null;
}): JsonLd {
  const url = absoluteUrl(p.path);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: p.name,
    url,
    category: p.category,
    ...(p.description ? { description: p.description } : {}),
    ...(p.image ? { image: absoluteUrl(p.image) } : {}),
    brand: { "@type": "Brand", name: p.sellerName },
    ...(p.priceKobo === null
      ? {}
      : {
          offers: {
            "@type": "Offer",
            url,
            priceCurrency: "NGN",
            // Kobo to naira without floating-point drift.
            price: `${p.priceKobo / 100n}.${(p.priceKobo % 100n).toString().padStart(2, "0")}`,
            availability: "https://schema.org/InStock",
            seller: { "@type": "Organization", name: p.sellerName, url: absoluteUrl(p.sellerPath) },
          },
        }),
  };
}

export function faqJsonLd(items: Array<{ q: string; a: string }>): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({ "@type": "Question", name: it.q, acceptedAnswer: { "@type": "Answer", text: it.a } })),
  };
}

export function articleJsonLd(a: { path: string; headline: string; description: string; datePublished: string; dateModified: string; authorName?: string }): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.headline,
    description: a.description,
    url: absoluteUrl(a.path),
    mainEntityOfPage: absoluteUrl(a.path),
    datePublished: lagosDateTime(a.datePublished),
    dateModified: lagosDateTime(a.dateModified),
    inLanguage: "en-NG",
    // Spelled out, not just {"@id"}: the full Organization is only on the homepage, and Google reads each page alone.
    author: a.authorName ? { "@type": "Person", name: a.authorName } : { "@type": "Organization", "@id": ORG_ID, name: "ProcureAI", url: SITE_URL },
    publisher: { "@type": "Organization", "@id": ORG_ID, name: "ProcureAI", url: SITE_URL, logo: { "@type": "ImageObject", url: LOGO_URL, width: 180, height: 180 } },
    image: `${SITE_URL}/opengraph-image`,
  };
}

/**
 * A full date-time with Nigeria's time zone, which Google expects for article dates. A plain day ("2026-12-02") is
 * read as 9am Lagos time; a time without a zone is taken as Lagos time (West Africa Time, UTC+1, no daylight saving).
 */
export function lagosDateTime(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T09:00:00+01:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)) return `${value}${value.length === 16 ? ":00" : ""}+01:00`;
  return value;
}

/**
 * Serialises JSON-LD for a <script type="application/ld+json"> block. Product names and descriptions are seller
 * text, so "<" is escaped: otherwise a seller could write "</script><script>..." into a listing and break out of
 * the data block into the page.
 */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
