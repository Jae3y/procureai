import type { MetadataRoute } from "next";
import { allPosts } from "@/lib/blog";
import { db } from "@/lib/db";
import { GUIDES } from "@/lib/guides";
import { log } from "@/lib/log";

const BASE = "https://procureai.com.ng";

/** The blog index (once there is a post) and every post, dated by its front matter. */
function blogEntries(): MetadataRoute.Sitemap {
  const posts = allPosts();
  if (posts.length === 0) return [];
  return [
    { url: `${BASE}/blog`, lastModified: new Date(`${posts[0]!.date}T00:00:00Z`), changeFrequency: "weekly", priority: 0.6 },
    ...posts.map((p) => ({ url: `${BASE}/blog/${p.slug}`, lastModified: new Date(`${p.date}T00:00:00Z`), changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}

/** Read on request (not at build time), so new products and sellers appear without a redeploy. */
export const dynamic = "force-dynamic";

const STATIC: MetadataRoute.Sitemap = [
  { url: `${BASE}/`, changeFrequency: "weekly", priority: 1 },
  { url: `${BASE}/market`, changeFrequency: "daily", priority: 0.9 },
  { url: `${BASE}/vendors/join`, changeFrequency: "monthly", priority: 0.8 },
  { url: `${BASE}/signup`, changeFrequency: "monthly", priority: 0.6 },
  { url: `${BASE}/help`, changeFrequency: "monthly", priority: 0.5 },
  { url: `${BASE}/guides/check-a-vendor-before-you-pay`, lastModified: new Date("2026-12-02"), changeFrequency: "monthly", priority: 0.6 },
  ...blogEntries(),
  { url: `${BASE}/guides`, lastModified: new Date("2026-12-06"), changeFrequency: "weekly", priority: 0.6 },
  ...GUIDES.map((g) => ({ url: `${BASE}/guides/${g.slug}`, lastModified: new Date(g.modified), changeFrequency: "monthly" as const, priority: 0.6 })),
  { url: `${BASE}/terms`, changeFrequency: "monthly", priority: 0.3 },
  { url: `${BASE}/privacy`, changeFrequency: "monthly", priority: 0.3 },
  { url: `${BASE}/refunds`, changeFrequency: "monthly", priority: 0.3 },
];

/**
 * The public pages, plus every live product and every registered seller's page (the pages most likely to bring
 * buyers in from search). Demo sellers and hidden products stay out. If the database can't be read, the static
 * pages are still listed.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const [listings, sellers] = await Promise.all([
      db().listing.findMany({
        where: { status: "ACTIVE", contact: { registeredAt: { not: null }, isDemo: false } },
        select: { id: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 5000,
      }),
      db().vendorContact.findMany({ where: { registeredAt: { not: null }, isDemo: false }, select: { id: true, registeredAt: true }, take: 5000 }),
    ]);
    return [
      ...STATIC,
      ...listings.map((l) => ({ url: `${BASE}/market/${l.id}`, lastModified: l.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
      ...sellers.map((s) => ({ url: `${BASE}/sellers/${s.id}`, ...(s.registeredAt ? { lastModified: s.registeredAt } : {}), changeFrequency: "weekly" as const, priority: 0.5 })),
    ];
  } catch (err) {
    log.warn({ err: String(err) }, "sitemap: database unavailable; listing the static pages only");
    return STATIC;
  }
}
