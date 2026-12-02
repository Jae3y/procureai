import type { Metadata } from "next";

/** The one public address. Canonical links and og:url resolve against it (it is also the root layout's metadataBase). */
export const SITE_URL = "https://procureai.com.ng";

/**
 * Metadata for a public page: its title and description, a canonical link to its clean path (no query string, so
 * filtered or tracked copies of a page point search engines at one address), and matching Open Graph and Twitter
 * tags. Next replaces a parent's openGraph/twitter objects wholesale rather than merging them, so every field the
 * layout set is repeated here. The og:image comes from app/opengraph-image.tsx.
 */
export function pageMetadata({ path, title, description }: { path: string; title: string; description: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: "ProcureAI", locale: "en_NG", url: path, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}
