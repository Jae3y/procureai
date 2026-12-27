import { DomainError } from "@/lib/domain/errors";
import { CATEGORIES } from "@/lib/domain/listings";
import { env } from "@/lib/env";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";
import { buildVendorDashboard } from "@/lib/views/account-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/vendor/dashboard — full JSON vendor dashboard (storefronts, profile, invitations, orders, track record and listings). */
export const GET = route({ name: "vendor.dashboard" }, async ({ req }) => {
  const account = await requireAccount(req);
  if (!account.vendorContactId) {
    throw new DomainError("not_vendor", "Register your business first to open a vendor dashboard.", 403);
  }
  const dashboard = await buildVendorDashboard({ ...account, vendorContactId: account.vendorContactId });
  const publicPath = `/sellers/${account.vendorContactId}`;
  const publicUrl = `${env().APP_BASE_URL.replace(/\/+$/, "")}${publicPath}`;
  return {
    body: {
      contactId: account.vendorContactId,
      publicPath,
      publicUrl,
      categories: CATEGORIES,
      ...dashboard,
    },
  };
});
