import { route } from "@/lib/http/route";
import { syncReply } from "@/lib/http/sync";
import { buildVendorView } from "@/lib/views/vendor-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/vendors/:token — what the vendor's phone shows, with ETag / X-Sync-Cursor conditional polling support. */
export const GET = route<undefined, { token: string }>(
  { name: "vendors.get", limits: ({ params, subject }) => [{ key: `vtok:${params.token.slice(0, 12)}:${subject}`, limit: 120, windowSeconds: 60 }] },
  async ({ params, req }) => {
    const view = await buildVendorView(params.token);
    const cursor = `${view.screen}:${view.order?.lastEventId ?? "0"}:${view.order?.status ?? ""}`;
    const urgentTick = Boolean(view.order && ["HELD", "STAGE_1_PAID", "CODE_VERIFIED", "RELEASED"].includes(view.order.status));
    return syncReply(req, cursor, view, { urgentTick });
  },
);
