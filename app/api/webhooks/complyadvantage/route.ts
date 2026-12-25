import { timingSafeEqual } from "node:crypto";
import { ComplyAdvantageWebhookSchema } from "@/lib/compliance/complyadvantage";
import { env } from "@/lib/env";
import { log, withLogContext } from "@/lib/log";

/**
 * POST /api/webhooks/complyadvantage
 *
 * Receives ComplyAdvantage Mesh monitoring & case events (e.g. "Monitored search updated",
 * "Risk level increased", "Case stage updated").
 *
 * - Always returns 200 quickly so Mesh never enters a 5xx retry storm.
 * - Verifies optional shared secret header when COMPLYADVANTAGE_WEBHOOK_SECRET is configured.
 * - Logs only non-PII event metadata (never raw screening details or vendor attribution).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifySharedSecret(provided: string | null, expected: string): boolean {
  if (!expected) return true;
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
  return withLogContext({}, async () => {
    try {
      const secret = env().COMPLYADVANTAGE_WEBHOOK_SECRET;
      const provided =
        request.headers.get("x-complyadvantage-secret") ?? request.headers.get("x-webhook-secret");
      if (!verifySharedSecret(provided, secret)) {
        log.warn("complyadvantage webhook secret INVALID; ignored");
        return Response.json({ received: true }, { status: 200 });
      }

      const rawBody = await request.text();
      let json: unknown = null;
      try {
        json = JSON.parse(rawBody);
      } catch {
        log.warn("complyadvantage webhook body was not valid JSON");
        return Response.json({ received: true }, { status: 200 });
      }

      const parsed = ComplyAdvantageWebhookSchema.safeParse(json);
      if (!parsed.success) {
        return Response.json({ received: true }, { status: 200 });
      }

      const { event_type, event, external_identifier, case_identifier, risk_level } = parsed.data;
      log.info(
        {
          event: event_type ?? event ?? "unknown",
          externalIdentifier: external_identifier ?? null,
          caseIdentifier: case_identifier ?? null,
          riskLevel: risk_level ?? null,
        },
        "complyadvantage webhook accepted",
      );

      return Response.json({ received: true }, { status: 200 });
    } catch (err) {
      log.error({ err }, "complyadvantage webhook handler failed; answered 200");
      return Response.json({ received: true }, { status: 200 });
    }
  });
}
