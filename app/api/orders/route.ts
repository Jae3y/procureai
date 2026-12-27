import { signRecordId } from "@/lib/crypto";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { route } from "@/lib/http/route";
import { buyerIdsFrom } from "@/lib/http/session";
import { formatNaira } from "@/lib/money";
import { orderRef } from "@/lib/views/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORDER_STATUSES = [
  "CREATED",
  "AWAITING_PAYMENT",
  "UNDERPAID",
  "HELD",
  "STAGE_1_PAID",
  "CODE_VERIFIED",
  "RELEASED",
  "COMPLETE",
  "PAYOUT_FAILED",
  "DISPUTED",
  "REFUNDED",
] as const;

/** GET /api/orders — paginated list of the signed-in (or demo) buyer's orders. */
export const GET = route({ name: "orders.list" }, async ({ req }) => {
  const buyerIds = await buyerIdsFrom(req);
  if (buyerIds.length === 0) throw new DomainError("sign_in_required", "Please sign in first.", 401);

  const url = new URL(req.url);
  const pageRaw = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "20", 10);
  const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(100, pageRaw)) : 1;
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, limitRaw)) : 20;
  const statusParam = url.searchParams.get("status")?.trim();
  const status = ORDER_STATUSES.find((s) => s === statusParam);

  const where = {
    request: { buyerId: { in: buyerIds } },
    ...(status ? { status } : {}),
  };

  const [total, rows] = await Promise.all([
    db().order.count({ where }),
    db().order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        request: { select: { id: true, item: true, quantity: true, isDemo: true } },
        vendor: { select: { name: true, label: true } },
      },
    }),
  ]);

  return {
    body: {
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      orders: rows.map((o) => ({
        id: o.id,
        number: o.number,
        ref: orderRef(o.number),
        requestId: o.request.id,
        item: o.request.item,
        quantity: o.request.quantity,
        isDemo: o.request.isDemo,
        vendorName: o.vendor.name ?? o.vendor.label,
        amountKobo: o.amountKobo,
        amountFormatted: formatNaira(o.amountKobo),
        amountAcceptedKobo: o.amountAcceptedKobo,
        status: o.status,
        deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
        autoReleaseAt: o.autoReleaseAt ? o.autoReleaseAt.toISOString() : null,
        receiptHref: !["CREATED", "AWAITING_PAYMENT"].includes(o.status) ? `/orders/${o.id}/receipt` : null,
        recordHref: `/r/${signRecordId(o.id)}`,
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
      })),
    },
  };
});
