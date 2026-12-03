import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paystack signs the exact raw request body bytes with HMAC-SHA512 using PAYSTACK_SECRET_KEY
 * and sends the lowercase hex digest in `x-paystack-signature`.
 */
export type PaystackSignatureResult =
  | { valid: true; method: "hmac-sha512-raw" }
  | { valid: false; reason: "missing-header" | "malformed-header" | "mismatch" };

export function signPaystackRaw(rawBody: string, secretKey: string): string {
  return createHmac("sha512", secretKey).update(rawBody, "utf8").digest("hex");
}

export function verifyPaystackSignature(rawBody: string, header: string | null | undefined, secretKey: string): PaystackSignatureResult {
  if (!header) return { valid: false, reason: "missing-header" };
  const cleaned = header.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(cleaned)) return { valid: false, reason: "malformed-header" };
  const expected = signPaystackRaw(rawBody, secretKey);
  const a = Buffer.from(cleaned, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return { valid: false, reason: "mismatch" };
  return timingSafeEqual(a, b) ? { valid: true, method: "hmac-sha512-raw" } : { valid: false, reason: "mismatch" };
}
