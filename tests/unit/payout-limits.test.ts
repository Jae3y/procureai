import { afterEach, describe, expect, it } from "vitest";
import { assertPayableInStages } from "@/lib/domain/approve";
import { splitIntoParts } from "@/lib/domain/payout-parts";
import { resetEnvCache } from "@/lib/env";
import { payments } from "@/lib/payments";

/**
 * Kora pays out ₦1,000 to ₦10,000,000 per transfer by default (configurable via KORA_MAX_PAYOUT_NAIRA, e.g.
 * ₦500,000 on Tier 1). The smallest order whose 30% reaches ₦1,000 is ₦3,333.34. A stage above the per-transfer
 * maximum is paid in parts, capped by both ₦100,000,000 and MAX_PARTS × maxPayoutKobo.
 */
describe("orders must be payable in two stages", () => {
  afterEach(() => {
    delete process.env.KORA_MAX_PAYOUT_NAIRA;
    delete process.env.KORA_MAX_CHARGE_NAIRA;
    resetEnvCache();
  });

  it("accepts the smallest payable order and the ₦100,000,000 ceiling", () => {
    expect(() => assertPayableInStages(333_334n)).not.toThrow();
    expect(() => assertPayableInStages(10_000_000_000n)).not.toThrow();
  });

  it("refuses an order whose 30% would be under the ₦1,000 payout minimum", () => {
    expect(() => assertPayableInStages(333_333n)).toThrowError(expect.objectContaining({ code: "order_too_small" }));
  });

  it("accepts an order whose 70% is over the ₦10,000,000 per-transfer maximum: it is paid in parts", () => {
    expect(() => assertPayableInStages(1_428_571_429n)).not.toThrow();
    expect(() => assertPayableInStages(5_000_000_000n)).not.toThrow(); // ₦50,000,000
  });

  it("refuses an order above the ₦100,000,000 ceiling, with the ceiling in the message", () => {
    expect(() => assertPayableInStages(10_000_000_001n)).toThrowError(expect.objectContaining({ code: "order_too_large", userMessage: expect.stringContaining("₦100,000,000") }));
  });

  it("allows an ordinary order", () => {
    expect(() => assertPayableInStages(126_000_000n)).not.toThrow(); // ₦1,260,000
  });

  it("respects Kora Tier 1 limits (₦500,000 payout cap) via env and refuses orders that would exceed MAX_PARTS", () => {
    process.env.KORA_MAX_PAYOUT_NAIRA = "500000";
    process.env.KORA_MAX_CHARGE_NAIRA = "10000000";
    resetEnvCache();

    expect(payments().limits.maxPayoutKobo).toBe(50_000_000n);
    expect(payments().limits.maxChargeKobo).toBe(1_000_000_000n);
    // 70% of ₦1,000,000 = ₦700,000 → automatically splits into two ₦350,000 parts under Tier 1.
    expect(splitIntoParts(70_000_000n, payments().limits.maxPayoutKobo)).toEqual([35_000_000n, 35_000_000n]);
    expect(() => assertPayableInStages(100_000_000n)).not.toThrow();
    // 50 parts × ₦500,000 = ₦25,000,000 max Stage 2 → a ₦50,000,000 order (Stage 2 = ₦35,000,000) is refused upfront.
    expect(() => assertPayableInStages(5_000_000_000n)).toThrowError(expect.objectContaining({ code: "order_too_large" }));
  });
});
