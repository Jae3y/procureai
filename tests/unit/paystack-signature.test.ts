import { describe, expect, it } from "vitest";
import { signPaystackRaw, verifyPaystackSignature } from "@/lib/paystack/signature";

const SECRET = "sk_test_paystack_signature_unit_secret";

describe("Paystack webhook HMAC-SHA512 signature verification", () => {
  it("accepts a valid raw-body HMAC-SHA512 signature", () => {
    const body = JSON.stringify({ event: "charge.success", data: { reference: "PA-123", amount: 500000 } });
    const sig = signPaystackRaw(body, SECRET);
    expect(verifyPaystackSignature(body, sig, SECRET)).toEqual({ valid: true, method: "hmac-sha512-raw" });
  });

  it("rejects tampered bytes, wrong keys, missing headers, and malformed headers", () => {
    const body = JSON.stringify({ event: "charge.success", data: { reference: "PA-123", amount: 500000 } });
    const sig = signPaystackRaw(body, SECRET);
    expect(verifyPaystackSignature(body.replace("500000", "900000"), sig, SECRET)).toEqual({ valid: false, reason: "mismatch" });
    expect(verifyPaystackSignature(body, sig, "sk_test_wrong_key")).toEqual({ valid: false, reason: "mismatch" });
    expect(verifyPaystackSignature(body, null, SECRET)).toEqual({ valid: false, reason: "missing-header" });
    expect(verifyPaystackSignature(body, "not-a-sha512-hex", SECRET)).toEqual({ valid: false, reason: "malformed-header" });
  });
});
