import { route } from "@/lib/http/route";
import { isAdmin, requireBuyerOfOrder } from "@/lib/http/session";
import { syncReply } from "@/lib/http/sync";
import { buildOrderView } from "@/lib/views/order-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route<undefined, { id: string }>({ name: "orders.get" }, async ({ params, req }) => {
  await requireBuyerOfOrder(req, params.id);
  const view = await buildOrderView(params.id, isAdmin(req) ? "admin" : "buyer");
  const cursor = `${view.lastEventId}:${view.status}`;
  const urgentTick = ["AWAITING_PAYMENT", "UNDERPAID", "HELD", "STAGE_1_PAID", "CODE_VERIFIED", "RELEASED"].includes(view.status);
  return syncReply(req, cursor, view, { urgentTick });
});
