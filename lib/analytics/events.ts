import { createHash } from "node:crypto";
import type { Attribution } from "@/lib/attribution";

/**
 * What ProcureAI tells PostHog, and the rules it follows.
 *
 *  - A person is only ever an internal id (Account.id, or a vendor contact id before they have an account). Never an
 *    email, phone, name, address, bank detail or anything from an order.
 *  - Every property comes from the ALLOWED list below. A builder drops anything else, so a careless caller cannot leak
 *    a field by adding it.
 *  - A test-mode payment is a different event name (payment_completed_test), so it can never be summed as revenue.
 */

export const EVENTS = [
  "buyer_signup_completed",
  "vendor_signup_completed",
  "request_created",
  "activated",
  "quote_received",
  "order_started",
  "payment_completed",
  "payment_completed_test",
] as const;
export type EventName = (typeof EVENTS)[number];

/** The only property names that may leave the server. Opaque ids, campaign tags, the sign-up answer, a method, a mode and an amount. */
export const ALLOWED_PROPERTIES = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "ref",
  "heard_from",
  "method",
  "request_id",
  "quote_id",
  "order_id",
  "amount_minor",
  "currency",
  "payments_mode",
] as const;
type AllowedProperty = (typeof ALLOWED_PROPERTIES)[number];
type PropValue = string | number | boolean;
export type EventProps = Partial<Record<AllowedProperty, PropValue>>;

export type CapturePayload = {
  event: EventName;
  distinct_id: string;
  /** Deterministic, so the same fact sent twice is stored once. */
  uuid: string;
  timestamp: string;
  properties: Record<string, PropValue>;
};

/** A stable UUID (v5-shaped) from the event name and the thing it happened to. */
export function eventUuid(event: EventName, entityId: string): string {
  const h = createHash("sha1").update(`procureai:${event}:${entityId}`).digest("hex");
  const variant = ((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}

/** A person's id as PostHog sees it: the internal id, nothing derived from their details. */
const ID_SHAPE = /^[A-Za-z0-9_-]{8,64}$/;

/** First-touch tags as event properties; only the ones that exist. */
export function attributionProps(a: Partial<Attribution> | null | undefined): EventProps {
  const out: EventProps = {};
  if (a?.utmSource) out.utm_source = a.utmSource;
  if (a?.utmMedium) out.utm_medium = a.utmMedium;
  if (a?.utmCampaign) out.utm_campaign = a.utmCampaign;
  if (a?.utmContent) out.utm_content = a.utmContent;
  if (a?.ref) out.ref = a.ref;
  return out;
}

/** The sign-up question's answer as a short lower-case tag (founder, search, friend...). Only the fixed choice: the free-text note never leaves the database. */
export function heardFromProps(heardFrom: string | null | undefined): EventProps {
  return heardFrom && /^[A-Z]{1,12}$/.test(heardFrom) ? { heard_from: heardFrom.toLowerCase() } : {};
}

export function buildPayload(event: EventName, distinctId: string, entityId: string, at: Date, props: EventProps = {}): CapturePayload {
  if (!ID_SHAPE.test(distinctId)) throw new Error("analytics: distinct id must be an internal id");
  const allowed = new Set<string>(ALLOWED_PROPERTIES);
  const properties: Record<string, PropValue> = {};
  for (const [k, v] of Object.entries(props)) {
    if (allowed.has(k) && v !== undefined && v !== null && v !== "") properties[k] = v;
  }
  // Server events carry no visitor address: don't let PostHog geo-locate them from the server's IP.
  properties["$geoip_disable"] = true;
  return { event, distinct_id: distinctId, uuid: eventUuid(event, entityId), timestamp: at.toISOString(), properties };
}

/** payment_completed is real money; anything paid with sandbox keys (or in demo mode) is filed as payment_completed_test. */
export function paymentEventName(mode: "live" | "test"): "payment_completed" | "payment_completed_test" {
  return mode === "live" ? "payment_completed" : "payment_completed_test";
}

/**
 * The same split the growth-stats endpoint uses for buyers: every account except one opened by the vendor registration
 * form. (Accounts from before signupMethod was kept are recognised by shape.) Keep in step with BUYER_ACCOUNT in lib/growth-stats.ts.
 */
export function isBuyerAccount(a: { signupMethod: string | null; vendorContactId: string | null; googleSub: string | null; intent: string | null }): boolean {
  if (a.signupMethod === "vendor") return false;
  if (a.signupMethod === null && a.vendorContactId !== null && a.googleSub === null && a.intent === null) return false;
  return true;
}
