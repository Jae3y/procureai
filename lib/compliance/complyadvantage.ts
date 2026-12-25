import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "@/lib/log";

/**
 * ComplyAdvantage Mesh client (ComplyLaunch program).
 *
 * Contract compliance note (confirmed by ComplyAdvantage on Dec 16, 2026):
 * - Raw screening data returned by ComplyAdvantage MUST remain strictly internal.
 * - Buyers and vendors may only see ProcureAI's own internal status ("CLEAR" | "REVIEW" | "FLAGGED"),
 *   never third-party screening details, list names, or source attribution.
 */

export type ScreeningDecision = "CLEAR" | "REVIEW" | "FLAGGED" | "UNAVAILABLE";

export const ScreenEntityInputSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("company"),
    externalIdentifier: z.string().min(1).max(128),
    legalName: z.string().min(1).max(255),
    country: z.string().length(2).default("NG"),
    registrationNumber: z.string().max(100).optional(),
  }),
  z.object({
    type: z.literal("person"),
    externalIdentifier: z.string().min(1).max(128),
    firstName: z.string().min(1).max(128),
    lastName: z.string().min(1).max(128),
    country: z.string().length(2).default("NG"),
  }),
]);

export type ScreenEntityInput = z.infer<typeof ScreenEntityInputSchema>;

export type ScreeningResult = {
  /** ProcureAI's own status — safe to expose internally or map to customer-facing copy. */
  decision: ScreeningDecision;
  /** Internal reference only — NEVER expose Mesh IDs or raw payloads to buyers/vendors. */
  internalReference: string | null;
  /** True when the screening call actually executed against Mesh. */
  checked: boolean;
};

export const ComplyAdvantageWebhookSchema = z.object({
  event_type: z.string().optional(),
  event: z.string().optional(),
  customer_identifier: z.string().optional(),
  external_identifier: z.string().optional(),
  case_identifier: z.string().optional(),
  risk_level: z.string().optional(),
  timestamp: z.string().optional(),
});

export function isComplyAdvantageConfigured(): boolean {
  const e = env();
  return Boolean(e.COMPLYADVANTAGE_API_KEY && e.COMPLYADVANTAGE_BASE_URL && e.COMPLYADVANTAGE_CONFIGURATION_ID);
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  const e = env();
  if (!e.COMPLYADVANTAGE_CLIENT_ID) {
    // Direct bearer API key fallback
    return e.COMPLYADVANTAGE_API_KEY;
  }

  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 30_000) {
    return cachedToken.value;
  }

  const base = e.COMPLYADVANTAGE_BASE_URL.replace(/\/+$/, "");
  const res = await fetch(`${base}/v3/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      access_key: e.COMPLYADVANTAGE_CLIENT_ID,
      secret: e.COMPLYADVANTAGE_API_KEY,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(`ComplyAdvantage token request failed (${res.status})`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("ComplyAdvantage token response missing access_token");
  }

  cachedToken = {
    value: data.access_token,
    expiresAt: now + (data.expires_in ?? 3600) * 1000,
  };
  return cachedToken.value;
}

function mapRiskToDecision(payload: Record<string, unknown>): ScreeningDecision {
  const stepOutput = (payload.step_output ?? payload) as Record<string, unknown>;
  const riskLevel =
    typeof stepOutput.risk_level === "string"
      ? stepOutput.risk_level.toUpperCase()
      : typeof payload.risk_level === "string"
        ? payload.risk_level.toUpperCase()
        : "";
  const alertCount = typeof stepOutput.alert_count === "number" ? stepOutput.alert_count : null;
  const alerts = Array.isArray(stepOutput.alert_identifiers) ? stepOutput.alert_identifiers.length : null;
  const caseStatus = typeof stepOutput.case_status === "string" ? stepOutput.case_status.toUpperCase() : "";

  if (riskLevel === "HIGH" || riskLevel === "CRITICAL" || caseStatus === "REJECTED") {
    return "FLAGGED";
  }
  if (riskLevel === "MEDIUM" || (alertCount !== null && alertCount > 0) || (alerts !== null && alerts > 0)) {
    return "REVIEW";
  }
  if (riskLevel === "LOW" || riskLevel === "NO_RISK" || alertCount === 0 || alerts === 0) {
    return "CLEAR";
  }
  return "REVIEW";
}

/**
 * Screens a vendor (company) or director (person) via ComplyAdvantage Mesh API v2
 * using the active "ProcureAI Vendor & Director Screening" configuration.
 *
 * Fails soft to "UNAVAILABLE" so an API outage never wrongly marks a vendor as flagged.
 */
export async function screenEntity(input: ScreenEntityInput): Promise<ScreeningResult> {
  if (!isComplyAdvantageConfigured()) {
    return { decision: "UNAVAILABLE", internalReference: null, checked: false };
  }

  const parsed = ScreenEntityInputSchema.parse(input);
  const e = env();
  const base = e.COMPLYADVANTAGE_BASE_URL.replace(/\/+$/, "");

  const requestBody =
    parsed.type === "company"
      ? {
          customer: {
            external_identifier: parsed.externalIdentifier,
            company: {
              legal_name: parsed.legalName,
              incorporation_country: parsed.country,
              ...(parsed.registrationNumber ? { registration_number: parsed.registrationNumber } : {}),
            },
          },
          configuration: {
            screening_configuration_identifier: e.COMPLYADVANTAGE_CONFIGURATION_ID,
          },
          monitoring: {
            entity_screening: {
              enabled: true,
            },
          },
        }
      : {
          customer: {
            external_identifier: parsed.externalIdentifier,
            person: {
              first_name: parsed.firstName,
              last_name: parsed.lastName,
              nationality: parsed.country,
            },
          },
          configuration: {
            screening_configuration_identifier: e.COMPLYADVANTAGE_CONFIGURATION_ID,
          },
          monitoring: {
            entity_screening: {
              enabled: true,
            },
          },
        };

  try {
    const token = await getAccessToken();
    const res = await fetch(`${base}/v2/workflows/sync/create-and-screen?last_sync_step=ALERTING`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      log.warn({ status: res.status, entityType: parsed.type }, "complyadvantage screening request failed");
      return { decision: "UNAVAILABLE", internalReference: null, checked: false };
    }

    const body = (await res.json()) as Record<string, unknown>;
    const customer = body.customer as Record<string, unknown> | undefined;
    const ref =
      typeof customer?.identifier === "string"
        ? customer.identifier
        : typeof body.customer_identifier === "string"
          ? body.customer_identifier
          : typeof body.identifier === "string"
            ? body.identifier
            : null;

    return {
      decision: mapRiskToDecision(body),
      internalReference: ref,
      checked: true,
    };
  } catch (err) {
    log.warn({ err, entityType: parsed.type }, "complyadvantage screening error");
    return { decision: "UNAVAILABLE", internalReference: null, checked: false };
  }
}
