import { env } from "@/lib/env";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";
import { buildAccountView } from "@/lib/views/account-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/account — full signed-in buyer account overview, settings, notifications and recent purchases. */
export const GET = route({ name: "account.get" }, async ({ req }) => {
  const account = await requireAccount(req);
  const view = await buildAccountView(account);
  return {
    body: {
      id: account.id,
      phone: account.phone,
      intent: account.intent,
      organisation: account.organisation,
      needsOnboarding: !account.intent && !account.vendorContactId,
      paymentMode: env().koraMode,
      ...view,
    },
  };
});
