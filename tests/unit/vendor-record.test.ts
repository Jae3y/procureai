import { describe, expect, it } from "vitest";
import type { Spec } from "@/lib/ai/fallback";
import { type RankQuote, rankFallback } from "@/lib/ai/rank";
import { summarise } from "@/lib/domain/vendor-record";

const deadline = new Date("2026-12-10T00:00:00Z");
const order = (status: string, deliveredAt: string | null = null, paid = 0n) => ({
  status,
  deliveredAt: deliveredAt ? new Date(deliveredAt) : null,
  deadline,
  payouts: paid ? [{ status: "SUCCESS", amountKobo: paid }, { status: "FAILED", amountKobo: 999n }] : [],
});

describe("vendor record", () => {
  it("counts only orders that got going, and only successful payouts as money received", () => {
    const r = summarise([order("COMPLETE", "2026-12-09T10:00:00Z", 100n), order("HELD"), order("AWAITING_PAYMENT"), order("CREATED")]);
    expect(r).toMatchObject({ ordersWon: 2, completed: 1, inProgress: 1, problems: 0, receivedKobo: 100n, reliabilityPct: 100 });
  });

  it("does not mark a vendor down for work still in progress, but does for disputes and refunds", () => {
    const r = summarise([order("COMPLETE"), order("COMPLETE"), order("DISPUTED"), order("REFUNDED"), order("RELEASED")]);
    expect(r).toMatchObject({ completed: 2, problems: 2, inProgress: 1, reliabilityPct: 50 });
  });

  it("treats delivery on the deadline day (Lagos) as on time, and the next day as late", () => {
    const r = summarise([order("COMPLETE", "2026-12-10T22:00:00Z"), order("COMPLETE", "2026-12-10T23:30:00Z")]);
    expect(r).toMatchObject({ delivered: 2, deliveredOnTime: 1 });
  });

  it("is proven only with 3+ completed orders and 90%+ reliability", () => {
    expect(summarise([order("COMPLETE"), order("COMPLETE")]).proven).toBe(false);
    expect(summarise([order("COMPLETE"), order("COMPLETE"), order("COMPLETE")]).proven).toBe(true);
    expect(summarise([...Array(8).fill(0).map(() => order("COMPLETE")), order("DISPUTED"), order("DISPUTED")]).proven).toBe(false);
    expect(summarise([]).reliabilityPct).toBeNull();
  });
});

describe("ranking: a vendor the buyer trusts wins when the price is close", () => {
  const spec: Spec = { item: "Branded T-shirts", quantity: 100, budgetKobo: 40_000_000n, deadline: "2026-12-20" };
  const q = (id: string, totalKobo: bigint, trusted: RankQuote["trusted"] = null): RankQuote => ({
    id,
    label: `Vendor ${id}`,
    vendorName: null,
    registeredName: null,
    verdict: "VERIFIED",
    failureReason: null,
    matchMethod: "COMPANY",
    totalKobo,
    meetsSpec: true,
    readyDate: null,
    trusted,
  });

  it("picks the earlier vendor at 4% more, and explains it", () => {
    const r = rankFallback(spec, [q("A", 30_000_000n), q("B", 31_200_000n, "REPEAT")]);
    expect(r.chosenQuoteId).toBe("B");
    expect(r.reasoning).toContain("Vendor B delivered your last order and costs only");
  });

  it("keeps the cheapest vendor when the trusted one is more than 5% dearer", () => {
    const r = rankFallback(spec, [q("A", 30_000_000n), q("B", 31_600_000n, "REPEAT")]);
    expect(r.chosenQuoteId).toBe("A");
  });

  it("prefers the vendor who delivered before over one who is merely proven", () => {
    const r = rankFallback(spec, [q("A", 30_000_000n), q("B", 30_300_000n, "PROVEN"), q("C", 30_600_000n, "REPEAT")]);
    expect(r.chosenQuoteId).toBe("C");
    expect(r.rankedQuoteIds[0]).toBe("C");
  });

  it("never lets trust lift an unverified vendor", () => {
    const failed: RankQuote = { ...q("B", 30_100_000n, "REPEAT"), verdict: "FAILED", failureReason: "no business found" };
    expect(rankFallback(spec, [q("A", 30_000_000n), failed]).chosenQuoteId).toBe("A");
  });
});
