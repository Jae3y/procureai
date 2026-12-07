import type { ErrorEvent, EventHint } from "@sentry/nextjs";

/**
 * Settings shared by the browser, Node and Edge Sentry setups. Import-free of app code (no env(), no db) so all three
 * runtimes can load it. Sentry stays OFF until a DSN is set: initSentry() does nothing without one.
 *
 * What we never send: IP addresses / cookies / request bodies (sendDefaultPii: false), emails, phone numbers, and
 * anything under a payment, bank or password key. beforeSend() enforces this on every event as a second layer.
 */

/** The DSN for this runtime: the server may use the private SENTRY_DSN, the browser only the public one. */
export function sentryDsn(): string {
  return (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN || "").trim();
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Nigerian numbers (+234…, 0803…) and any long digit run that looks like a phone, card or account number. */
const PHONE = /(?:\+?234|\b0)[789][01]\d{8}\b|\+?\d[\d\s-]{8,}\d/g;
/** Key names (split into words, so "accountNumber" and "account_number" both match) whose values are never sent. */
const SENSITIVE_WORDS = new Set(["email", "phone", "mobile", "msisdn", "password", "passwd", "secret", "token", "authorization", "cookie", "card", "cvv", "pan", "iban", "bvn", "nin", "payment", "payin", "reference", "amount", "kobo", "signature", "otp", "bank", "address"]);
export function isSensitiveKey(key: string): boolean {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/);
  return words.some((w) => SENSITIVE_WORDS.has(w)) || words.join("").includes("accountnumber");
}

export function scrubString(value: string): string {
  return value.replace(EMAIL, "[email]").replace(PHONE, "[number]");
}

/** Walks any JSON-ish value: sensitive keys are replaced, every string has emails and numbers masked. */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[deep]";
  if (typeof value === "string") return scrubString(value);
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = isSensitiveKey(k) ? "[removed]" : scrubValue(v, depth + 1);
    return out;
  }
  return value;
}

/** Private links (/v/<invite>, /r/<record>) and order ids are secrets in themselves. */
function cleanUrl(url: string): string {
  try {
    const u = new URL(url, "https://procureai.invalid");
    const path = u.pathname.replace(/^\/(v|r|orders|buy|verify|reset|unsubscribe)\/[^/]+/, "/$1/[link]");
    return url.startsWith("/") ? path : `${u.origin}${path}`;
  } catch {
    return "";
  }
}

export function beforeSend(event: ErrorEvent, _hint?: EventHint): ErrorEvent | null {
  const e = { ...event } as ErrorEvent & Record<string, unknown>;
  // The person is never identified to Sentry.
  delete e.user;
  if (e.request) {
    const { url, method } = e.request;
    e.request = { ...(url ? { url: cleanUrl(url) } : {}), ...(method ? { method } : {}) };
  }
  if (e.message) e.message = scrubString(e.message);
  for (const ex of e.exception?.values ?? []) if (ex.value) ex.value = scrubString(ex.value);
  if (e.extra) e.extra = scrubValue(e.extra) as typeof e.extra;
  if (e.contexts) e.contexts = scrubValue(e.contexts) as typeof e.contexts;
  if (e.tags) e.tags = scrubValue(e.tags) as typeof e.tags;
  if (e.breadcrumbs) {
    e.breadcrumbs = e.breadcrumbs.map((b) => ({
      ...b,
      ...(b.message ? { message: scrubString(b.message) } : {}),
      ...(b.data ? { data: scrubValue(b.data) as typeof b.data } : {}),
    }));
  }
  return e;
}

export function sentryOptions(dsn: string) {
  return {
    dsn,
    sendDefaultPii: false,
    release: process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_GIT_SHA || undefined,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
    // Errors only: no performance tracing and no session replay.
    tracesSampleRate: 0,
    beforeSend,
  };
}
