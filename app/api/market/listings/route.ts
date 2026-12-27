import { CATEGORIES, searchListings, standingOf } from "@/lib/domain/listings";
import { route } from "@/lib/http/route";
import { formatNaira } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/market/listings — JSON search, category filter and pagination over live marketplace products. */
export const GET = route(
  {
    name: "market.listings.list",
    limits: ({ subject }) => [{ key: `market-list:${subject}`, limit: 120, windowSeconds: 600 }],
  },
  async ({ req }) => {
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? undefined;
    const category = url.searchParams.get("category") ?? undefined;
    const city = url.searchParams.get("city") ?? undefined;
    const pageRaw = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
    const result = await searchListings({ q, category, city, page: Number.isFinite(pageRaw) ? pageRaw : 1 });
    const standing = await standingOf([...new Set(result.rows.map((r) => r.contact.id))]);

    return {
      body: {
        total: result.total,
        page: result.page,
        pages: result.pages,
        categories: CATEGORIES,
        listings: result.rows.map((r) => ({
          id: r.id,
          title: r.title,
          category: r.category,
          priceKobo: r.priceKobo,
          priceFormatted: r.priceKobo !== null ? formatNaira(r.priceKobo) : null,
          unit: r.unit,
          minOrder: r.minOrder,
          photoUrl: r.photoType ? `/api/market/listings/${r.id}/photo` : null,
          updatedAt: r.updatedAt.toISOString(),
          seller: {
            id: r.contact.id,
            businessName: r.contact.businessName,
            city: r.contact.city,
            standing: standing.get(r.contact.id) ?? null,
          },
        })),
      },
    };
  },
);
