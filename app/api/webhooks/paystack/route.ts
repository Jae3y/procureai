import { reconcileCharge } from "@/lib/domain/payin";
import { reconcilePayout } from "@/lib/domain/payouts";
import { reconcileRefund } from "@/lib/domain/refunds";
import { env } from "@/lib/env";
import { runAfterResponse } from "@/lib/http/after";
import { log, withLogContext } from "@/lib/log";
import { PaystackWebhookPayload } from "@/lib/paystack/schemas";
import { verifyPaystackSignature } from "@/lib/paystack/signature";

/**
 * POST /api/webhooks/paystack
 *
 * - Reads raw body bytes and verifies `x-paystack-signature` (HMAC-SHA512 with PAYSTACK_SECRET_KEY).
 * - Never trusts webhook amounts: every valid event triggers the same provider-agnostic reconcile
 *   functions (which re-query Paystack directly under the order lock).
 * - Always answers 200 quickly so Paystack never enters a 5xx retry storm.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return withLogContext({}, async () => {
    try {
      const secret = env().PAYSTACK_SECRET_KEY;
      if (!secret) return Response.json({ received: true }, { status: 200 });

      const rawBody = await request.text();
      const sig = verifyPaystackSignature(rawBody, request.headers.get("x-paystack-signature"), secret);
      if (!sig.valid) {
        log.warn({ reason: sig.reason }, "paystack webhook signature INVALID; ignored");
        return Response.json({ received: true }, { status: 200 });
      }

      let json: unknown = null;
      try {
        json = JSON.parse(rawBody);
      } catch {
        log.warn("paystack webhook body was not valid JSON");
        return Response.json({ received: true }, { status: 200 });
      }

      const parsed = PaystackWebhookPayload.safeParse(json);
      if (!parsed.success) return Response.json({ received: true }, { status: 200 });

      const { event, data } = parsed.data;
      const reference = data.reference ?? data.transaction_reference ?? (data.id !== undefined ? String(data.id) : null);
      if (!reference) return Response.json({ received: true }, { status: 200 });

      const cause = { type: "WEBHOOK" as const, id: `paystack:${event}:${reference}` };
      if (event === "charge.success") {
        runAfterResponse("paystack-webhook-charge", () => reconcileCharge(reference, cause));
      } else if (event === "transfer.success" || event === "transfer.failed" || event === "transfer.reversed") {
        runAfterResponse("paystack-webhook-transfer", () => reconcilePayout(reference, cause));
      } else if (event === "refund.processed" || event === "refund.failed") {
        runAfterResponse("paystack-webhook-refund", () => reconcileRefund(reference, cause));
      }
      log.info({ event, reference }, "paystack webhook accepted");
      return Response.json({ received: true }, { status: 200 });
    } catch (err) {
      log.error({ err }, "paystack webhook handler failed; answered 200, poller will reconcile");
      return Response.json({ received: true }, { status: 200 });
    }
  });
}
