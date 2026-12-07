import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sweepAnalytics } from "@/lib/analytics/sweep";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/domain/settings";
import { resetEnvCache } from "@/lib/env";
import { fundOrder, makeOrderFixture } from "../helpers/factories";

type Sent = { event: string; distinct_id: string; uuid: string; properties: Record<string, unknown> };
const PII = /@example\.com|Ada Okafor|\+?2348031234567|notebook|0123456789/i;

let sent: Sent[];
const fetchOk = vi.fn(async (_url: string, init: { body: string }) => {
  sent.push(...(JSON.parse(init.body) as { batch: Sent[] }).batch);
  return { ok: true, status: 200 } as Response;
});
const doFetch = fetchOk as unknown as typeof fetch;

/** A signed-up buyer account for the request's buyer. */
async function accountFor(buyerId: string, data: Record<string, unknown> = {}) {
  return db().account.create({
    data: { email: `ada${buyerId}@example.com`, name: "Ada Okafor", phone: "+2348031234567", buyerId, signupMethod: "email", passwordHash: "x", ...data },
  });
}

beforeEach(async () => {
  sent = [];
  fetchOk.mockClear();
  process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_test_key";
  resetEnvCache();
  await setSetting("analyticsWatermark", new Date(Date.now() - 3_600_000).toISOString());
});

afterEach(() => {
  delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
  vi.unstubAllEnvs();
  resetEnvCache();
});

const later = () => new Date(Date.now() + 60_000);

describe("analytics sweep", () => {
  it("does nothing, and reads nothing, until the PostHog key is set", async () => {
    delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
    expect(await sweepAnalytics(later(), doFetch)).toEqual({ sent: 0, skipped: "off" });
    expect(fetchOk).not.toHaveBeenCalled();
  });

  it("starts from now on its first run: nothing old is back-filled", async () => {
    await db().demoSetting.deleteMany({ where: { key: "analyticsWatermark" } });
    const fx = await makeOrderFixture();
    await accountFor(fx.request.buyerId);
    expect(await sweepAnalytics(later(), doFetch)).toEqual({ sent: 0, skipped: "first-run" });
    expect(sent).toEqual([]);
    expect(await getSetting("analyticsWatermark")).not.toBe("");
  });

  it("reports the funnel with attribution, activates once, and never sends personal data", async () => {
    const fx = await makeOrderFixture();
    const buyerId = fx.request.buyerId;
    const account = await accountFor(buyerId, { utmSource: "x", utmMedium: "social", utmCampaign: "launch", utmContent: "post-42", ref: "creator-1", heardFrom: "FOUNDER", heardFromDetail: "Ada, 08031234567" });
    // A second real request by the same buyer is not a second activation.
    await db().request.create({ data: { buyerId, rawText: "50 notebooks", item: "notebooks", quantity: 50, budgetKobo: 1_000_000n, deadline: new Date("2027-02-01"), specParsedBy: "FALLBACK" } });
    await fundOrder(fx.order.id, fx.order.amountKobo);

    const r = await sweepAnalytics(later(), doFetch);
    expect(r.skipped).toBeNull();
    const byEvent = (e: string) => sent.filter((s) => s.event === e);
    expect(byEvent("buyer_signup_completed")).toHaveLength(1);
    expect(byEvent("buyer_signup_completed")[0]).toMatchObject({ distinct_id: account.id, properties: { utm_source: "x", utm_medium: "social", utm_campaign: "launch", utm_content: "post-42", ref: "creator-1", heard_from: "founder", method: "email" } });
    expect(byEvent("request_created")).toHaveLength(2);
    expect(byEvent("activated")).toHaveLength(1);
    expect(byEvent("quote_received")).toHaveLength(1);
    expect(byEvent("order_started")).toHaveLength(1);
    // The test env runs sandbox keys with demo mode on: money is never filed as live revenue.
    expect(byEvent("payment_completed")).toHaveLength(0);
    expect(byEvent("payment_completed_test")).toHaveLength(1);
    expect(byEvent("payment_completed_test")[0]?.properties).toMatchObject({ payments_mode: "test", currency: "NGN", amount_minor: Number(fx.order.amountKobo) });
    for (const s of sent) expect(s.distinct_id).toBe(account.id);
    expect(JSON.stringify(sent)).not.toMatch(PII);
  });

  it("files a real-money payment as payment_completed when payments are live", async () => {
    vi.stubEnv("KORA_SECRET_KEY", "sk_live_unit_tests_only_0000");
    vi.stubEnv("KORA_PUBLIC_KEY", "pk_live_unit_tests_only_0000");
    vi.stubEnv("DEMO_MODE", "false");
    vi.stubEnv("ADMIN_TOKEN", "an-admin-token-for-tests-0123456789");
    resetEnvCache();
    const fx = await makeOrderFixture();
    await accountFor(fx.request.buyerId);
    await fundOrder(fx.order.id, fx.order.amountKobo);
    await sweepAnalytics(later(), doFetch);
    expect(sent.filter((s) => s.event === "payment_completed")).toHaveLength(1);
    expect(sent.filter((s) => s.event === "payment_completed_test")).toHaveLength(0);
    expect(sent.find((s) => s.event === "payment_completed")?.properties.payments_mode).toBe("live");
  });

  it("skips demo requests and vendor-form accounts as buyers, and counts a vendor registration once", async () => {
    const fx = await makeOrderFixture();
    await db().request.update({ where: { id: fx.request.id }, data: { isDemo: true } });
    await accountFor(fx.request.buyerId, { signupMethod: "vendor" });
    const shop = await db().vendorContact.create({
      data: { businessName: "Shop", phone: "+2348030000001", category: "printing", city: "Owerri", registeredAt: new Date(), ownerName: "Ngozi Okafor", bankCode: "058", accountNumber: "0123456789", email: "shop@example.com", ref: "creator-2", heardFrom: "SEARCH" },
    });
    await sweepAnalytics(later(), doFetch);
    expect(sent.filter((s) => s.event === "buyer_signup_completed")).toHaveLength(0);
    expect(sent.filter((s) => ["request_created", "activated", "quote_received", "order_started"].includes(s.event))).toHaveLength(0);
    const v = sent.filter((s) => s.event === "vendor_signup_completed");
    expect(v).toHaveLength(1);
    expect(v[0]?.properties).toMatchObject({ ref: "creator-2", heard_from: "search" });
    expect(v[0]?.distinct_id).toBe(`vendor_${shop.id}`);
    expect(JSON.stringify(sent)).not.toMatch(PII);
  });

  it("re-reads an overlap on the next pass but sends the same uuids, and keeps the watermark when PostHog is down", async () => {
    const fx = await makeOrderFixture();
    await accountFor(fx.request.buyerId);
    const down = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const before = await getSetting("analyticsWatermark");
    const failed = await sweepAnalytics(later(), down as unknown as typeof fetch);
    expect(failed.sent).toBe(0);
    expect(await getSetting("analyticsWatermark")).toBe(before); // not advanced: the next pass retries
    await sweepAnalytics(later(), doFetch);
    const first = sent.map((s) => s.uuid).sort();
    expect(first.length).toBeGreaterThan(0);
    sent = [];
    await sweepAnalytics(new Date(Date.now() + 120_000), doFetch);
    expect(sent.map((s) => s.uuid).filter((u) => !first.includes(u))).toEqual([]); // anything re-sent has an uuid PostHog already has
  });
});
