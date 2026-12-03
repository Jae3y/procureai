import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SellerRecord } from "@/components/market-cards";
import { EMPTY_RECORD, summarise, type VendorRecord } from "@/lib/domain/vendor-record";

const render = (record: VendorRecord) => renderToStaticMarkup(createElement(SellerRecord, { record }));
const done = { status: "COMPLETE", deliveredAt: new Date("2026-12-01T10:00:00Z"), deadline: new Date("2026-12-10T00:00:00Z"), payouts: [{ status: "SUCCESS", amountKobo: 123_456_789n }] };

describe("public seller record", () => {
  it("shows nothing for a seller with no finished orders", () => {
    expect(render(EMPTY_RECORD)).toBe("");
  });

  it("shows completed orders, reliability and on-time deliveries, and never the money received", () => {
    const html = render(summarise([done, done]));
    expect(html).toContain("2 completed orders");
    expect(html).toContain("100% finished without a dispute");
    expect(html).toContain("2 of 2 delivered on time");
    expect(html).not.toContain("Proven vendor");
    expect(html).not.toMatch(/1,234,567|123456789/);
  });

  it("adds the Proven vendor badge from three completed orders", () => {
    expect(render(summarise([done, done, done]))).toContain("✓ Proven vendor");
  });

  it("is honest about a vendor with a dispute and one completed order", () => {
    const html = render(summarise([done, { ...done, status: "DISPUTED" }]));
    expect(html).toContain("1 completed order ");
    expect(html).toContain("50% finished without a dispute");
  });
});
