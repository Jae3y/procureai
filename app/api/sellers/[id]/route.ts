import { DomainError } from "@/lib/domain/errors";
import { publicSeller, standingOf } from "@/lib/domain/listings";
import { vendorRecord } from "@/lib/domain/vendor-record";
import { route } from "@/lib/http/route";
import { formatNaira } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/sellers/:id — public JSON storefront, verification standing, track record and active listings. */
export const GET = route<undefined, { id: string }>(
  {
    name: "sellers.get",
    limits: ({ subject }) => [{ key: `seller-get:${subject}`, limit: 120, windowSeconds: 600 }],
  },
  async ({ params }) => {
    const seller = await publicSeller(params.id);
    if (!seller) throw new DomainError("not_found", "Seller was not found.", 404);
    const [standingMap, record] = await Promise.all([standingOf([seller.id]), vendorRecord(seller.id)]);

    return {
      body: {
        seller: {
          id: seller.id,
          businessName: seller.businessName,
          city: seller.city,
          category: seller.category,
          foundingNumber: seller.foundingNumber,
          standing: standingMap.get(seller.id) ?? null,
          record,
          listings: seller.listings.map((l) => ({
            id: l.id,
            title: l.title,
            category: l.category,
            priceKobo: l.priceKobo,
            priceFormatted: l.priceKobo !== null ? formatNaira(l.priceKobo) : null,
            unit: l.unit,
            minOrder: l.minOrder,
            photoUrl: l.photoType ? `/api/market/listings/${l.id}/photo` : null,
          })),
        },
      },
    };
  },
);
