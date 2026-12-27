import { DomainError } from "@/lib/domain/errors";
import { publicListing, standingOf } from "@/lib/domain/listings";
import { vendorRecord } from "@/lib/domain/vendor-record";
import { route } from "@/lib/http/route";
import { accountFrom } from "@/lib/http/session";
import { formatNaira } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/market/listings/:id — JSON product detail, seller verification standing and track record. */
export const GET = route<undefined, { id: string }>(
  {
    name: "market.listings.get",
    limits: ({ subject }) => [{ key: `market-item:${subject}`, limit: 180, windowSeconds: 600 }],
  },
  async ({ params, req }) => {
    const [account, listing] = await Promise.all([accountFrom(req), publicListing(params.id)]);
    if (!listing) throw new DomainError("not_found", "Listing was not found.", 404);
    const [standingMap, record] = await Promise.all([standingOf([listing.contact.id]), vendorRecord(listing.contact.id)]);
    const isOwnListing = Boolean(
      account && (account.vendorContactId === listing.contact.id || (listing.contact.ownerAccountId && listing.contact.ownerAccountId === account.id)),
    );

    return {
      body: {
        listing: {
          id: listing.id,
          title: listing.title,
          description: listing.description,
          category: listing.category,
          priceKobo: listing.priceKobo,
          priceFormatted: listing.priceKobo !== null ? formatNaira(listing.priceKobo) : null,
          unit: listing.unit,
          minOrder: listing.minOrder,
          photoUrl: listing.photoType ? `/api/market/listings/${listing.id}/photo` : null,
          updatedAt: listing.updatedAt.toISOString(),
          isOwnListing,
          seller: {
            id: listing.contact.id,
            businessName: listing.contact.businessName,
            city: listing.contact.city,
            category: listing.contact.category,
            foundingNumber: listing.contact.foundingNumber,
            standing: standingMap.get(listing.contact.id) ?? null,
            record,
          },
        },
      },
    };
  },
);
