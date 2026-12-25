import { timingSafeEqual } from "node:crypto";
import { ComplyAdvantageWebhookSchema } from "@/lib/compliance/complyadvantage";
import { env } from "@/lib/env";
import { runAfterResponse } from "@/lib/http/after";
import { log, withLogContext } from "@/lib/log";
import { alertOwner } from "@/lib/notify/alerts";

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
      const eventName = event_type ?? event ?? "unknown";
      log.info(
        {
          event: eventName,
          externalIdentifier: external_identifier ?? null,
          caseIdentifier: case_identifier ?? null,
          riskLevel: risk_level ?? null,
        },
        "complyadvantage webhook accepted",
      );

      const normalizedRisk = (risk_level ?? "").toUpperCase();
      const isMonitoringAlert =
        normalizedRisk === "HIGH" ||
        normalizedRisk === "CRITICAL" ||
        /monitored|risk_level_increased|risk level increased/i.test(eventName);

      if (isMonitoringAlert && (external_identifier || case_identifier)) {
        const ref = external_identifier ?? case_identifier ?? "unknown";
        runAfterResponse("complyadvantage-ops-alert", async () => {
          await alertOwner(
            `compliance-webhook-${ref}`,
            "Ongoing compliance monitoring alert",
            [
              `Event: ${eventName}${normalizedRisk ? ` (risk: ${normalizedRisk})` : ""}.`,
              `Reference: ${ref}. Review the case in Mesh before approving or releasing any pending payouts.`,
            ],
          );
        });
      }

      return Response.json({ received: true }, { status: 200 });
    } catch (err) {
      log.error({ err }, "complyadvantage webhook handler failed; answered 200");
      return Response.json({ received: true }, { status: 200 });
    }
  });
}
