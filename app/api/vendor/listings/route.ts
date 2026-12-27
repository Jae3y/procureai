import { db } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { CATEGORIES, createListing } from "@/lib/domain/listings";
import { ListingBody, type ListingBodyT } from "@/lib/http/listing-input";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";
import { formatNaira } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/vendor/listings — lists the signed-in seller's active and paused marketplace products. */
export const GET = route({ name: "vendor.listings.list" }, async ({ req }) => {
  const account = await requireAccount(req);
  if (!account.vendorContactId) throw new DomainError("not_vendor", "Register your business first, then you can add products.", 403);
  const rows = await db().listing.findMany({
    where: { contactId: account.vendorContactId, status: { not: "REMOVED" } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      priceKobo: true,
      unit: true,
      minOrder: true,
      status: true,
      photoType: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return {
    body: {
      categories: CATEGORIES,
      listings: rows.map((l) => ({
        id: l.id,
        title: l.title,
        description: l.description,
        category: l.category,
        priceKobo: l.priceKobo,
        priceFormatted: l.priceKobo !== null ? formatNaira(l.priceKobo) : null,
        unit: l.unit,
        minOrder: l.minOrder,
        status: l.status === "PAUSED" ? "PAUSED" : "ACTIVE",
        hasPhoto: Boolean(l.photoType),
        photoUrl: l.photoType ? `/api/market/listings/${l.id}/photo` : null,
        createdAt: l.createdAt.toISOString(),
        updatedAt: l.updatedAt.toISOString(),
      })),
    },
  };
});

/** POST /api/vendor/listings — a registered seller adds a product to the marketplace. */
export const POST = route<ListingBodyT>(
  {
    name: "vendor.listings.create",
    input: ListingBody,
    idempotent: true,
    multipart: { maxBodyBytes: 1_500_000, fileFields: ["photo"], booleanFields: ["removePhoto"] },
    limits: ({ subject }) => [{ key: `listing-new:${subject}`, limit: 30, windowSeconds: 3600 }],
  },
  async ({ input, req }) => {
    const account = await requireAccount(req);
    const listing = await createListing(account, { ...input, priceKobo: input.price });
    return { status: 201, body: { id: listing.id } };
  },
);
