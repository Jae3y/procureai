import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/internal/growth-stats/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as registerPost } from "@/app/api/vendors/register/route";
import { db } from "@/lib/db";
import { googleSignIn, signInWithGoogle } from "@/lib/domain/accounts";
import { resetEnvCache } from "@/lib/env";
import { yesterdayInLagos } from "@/lib/growth-stats";
import { fundOrder, makeOrderFixture } from "../helpers/factories";
import { signupBody } from "../helpers/signup";

const TOKEN = "growth-stats-test-token-0123456789abcdef";

async function get(query: string, auth: string | null = `Bearer ${TOKEN}`) {
  const res = await GET(
    new Request(`http://localhost:3000/api/internal/growth-stats${query}`, { headers: auth ? { authorization: auth } : {} }),
    { params: Promise.resolve({}) },
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: JSON.parse(text) as Record<string, unknown> };
}

let n = 0;
/** An account (with its buyer) opened at a given instant. */
async function account(at: string, data: Record<string, unknown> = {}) {
  n += 1;
  const buyer = await db().buyer.create({ data: { name: `Person ${n}`, email: `person${n}@example.com` } });
  return db().account.create({ data: { email: `person${n}@example.com`, name: `Person ${n}`, buyerId: buyer.id, createdAt: new Date(at), ...data } });
}

/** A registered vendor profile (the database insists registered profiles are complete). */
async function vendor(phone: string, registeredAt: string, isDemo = false, extra: Record<string, unknown> = {}) {
  return db().vendorContact.create({
    data: { ...extra, businessName: `Shop ${phone}`, phone, category: "printing", city: "Owerri", registeredAt: new Date(registeredAt), isDemo, ownerName: "Ngozi Okafor", bankCode: "058", accountNumber: "0123456789", email: `shop${phone.replace(/\D/g, "")}@example.com` },
  });
}

async function request(buyerId: string, at: string, isDemo = false) {
  return db().request.create({
    data: {
      buyerId,
      rawText: "200 branded caps",
      item: "Branded caps",
      quantity: 200,
      budgetKobo: 50_000_000n,
      deadline: new Date("2026-12-20T00:00:00Z"),
      specParsedBy: "FALLBACK",
      isDemo,
      createdAt: new Date(at),
    },
  });
}

beforeEach(() => {
  process.env.GROWTH_STATS_TOKEN = TOKEN;
  resetEnvCache();
});

afterEach(() => {
  delete process.env.GROWTH_STATS_TOKEN;
  resetEnvCache();
});

describe("GET /api/internal/growth-stats: access", () => {
  it("is switched off (404) while GROWTH_STATS_TOKEN is unset", async () => {
    delete process.env.GROWTH_STATS_TOKEN;
    resetEnvCache();
    expect((await get("?date=2026-11-20")).status).toBe(404);
  });

  it("refuses a missing, wrong or malformed token with 401", async () => {
    expect((await get("?date=2026-11-20", null)).status).toBe(401);
    expect((await get("?date=2026-11-20", "Bearer wrong-token")).status).toBe(401);
    expect((await get("?date=2026-11-20", `Bearer ${TOKEN}x`)).status).toBe(401);
    expect((await get("?date=2026-11-20", TOKEN)).status).toBe(401); // no "Bearer " scheme
  });

  it("validates the date and is never cached", async () => {
    for (const bad of ["2026-02-30", "20261120", "yesterday", ""]) expect((await get(`?date=${bad}`)).status).toBe(400);
    const ok = await get("?date=2026-11-20");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
  });

  it("defaults to yesterday in Lagos", async () => {
    expect((await get("")).body.date).toBe(yesterdayInLagos(new Date()));
  });
});

describe("GET /api/internal/growth-stats: the numbers", () => {
  it("counts one Lagos day of sign-ups, by method and source, with vendors apart", async () => {
    // 2026-11-20 in Lagos is 2026-11-19T23:00Z .. 2026-11-20T23:00Z.
    const a = await account("2026-11-19T23:30:00Z", { signupMethod: "email", utmSource: "newsletter", heardFrom: "FRIEND", passwordHash: "x" }); // 00:30 Lagos: in
    const b = await account("2026-11-20T22:59:00Z", { signupMethod: "google", googleSub: "g-1", heardFrom: "WHATSAPP" }); // 23:59 Lagos: in
    await account("2026-11-20T12:00:00Z", { googleSub: "g-legacy" }); // from before signupMethod: Google, no password, source unknown
    await account("2026-11-20T13:00:00Z", { signupMethod: "email", referrerHost: "google.com", passwordHash: "x" });
    const c = await account("2026-11-19T22:59:00Z", { signupMethod: "email", passwordHash: "x" }); // 23:59 Lagos on the 19th: out
    const vendorForm = await account("2026-11-20T09:00:00Z", { signupMethod: "vendor" }); // the vendor form: not a buyer sign-up
    // A vendor-form account from before signupMethod was kept: vendor profile, no Google id, no buy/sell answer.
    const legacyShop = await vendor("+234 803 000 0009", "2026-11-10T10:00:00Z");
    await account("2026-11-20T09:30:00Z", { vendorContactId: legacyShop.id, passwordHash: "x" });
    // Visitor-typed sources that could carry personal data, or would collide with object keys, are bucketed as "other".
    await account("2026-11-20T14:00:00Z", { signupMethod: "email", utmSource: "08031234567", passwordHash: "x" });
    await account("2026-11-20T14:30:00Z", { signupMethod: "email", utmSource: "__proto__", passwordHash: "x" });
    await vendor("+234 803 000 0001", "2026-11-20T10:00:00Z");
    await vendor("+234 803 000 0002", "2026-11-20T10:00:00Z", true);
    await vendor("+234 803 000 0003", "2026-11-19T22:30:00Z"); // the 19th in Lagos

    // Activation: the first real request. a's first is today; b had one on the 18th; c's only one today is a demo.
    await request(a.buyerId, "2026-11-20T10:00:00Z");
    await request(a.buyerId, "2026-11-20T11:00:00Z");
    await request(b.buyerId, "2026-11-18T10:00:00Z");
    await request(b.buyerId, "2026-11-20T10:00:00Z");
    await request(c.buyerId, "2026-11-20T10:00:00Z", true);
    await request(vendorForm.buyerId, "2026-11-20T10:00:00Z"); // a vendor account buying: not a buyer activation

    const r = await get("?date=2026-11-20");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      product: "procureai",
      date: "2026-11-20",
      timezone: "Africa/Lagos",
      signups: 6,
      signups_by_method: { email: 4, google: 2 },
      signups_by_source: { newsletter: 1, whatsapp: 1, unknown: 1, "google.com": 1, other: 2 },
      signups_by_content: { unknown: 6 },
      signups_by_campaign: { unknown: 6 },
      signups_by_ref: { unknown: 6 },
      signups_by_heard_from: { friend: 1, whatsapp: 1, unknown: 5 }, // 6 buyers and the 1 vendor registration
      vendor_signups: 1,
      vendor_signups_by_ref: { unknown: 1 },
      vendor_signups_by_content: { unknown: 1 },
      activations: 1,
      purchases: 0,
      revenue_minor: 0,
      revenue_by_ref_minor: {},
      currency: "NGN",
      payments_mode: "test", // the test env runs a sk_test_ key with DEMO_MODE on
      totals: { users: 7, activated_users: 2, paying_customers: 0, vendors: 3 },
    });
    expect(typeof r.body.activation_definition).toBe("string");
    expect(new Date(r.body.generated_at as string).toString()).not.toBe("Invalid Date");

    // The day before only sees c, and the vendor registered late on the 19th.
    expect((await get("?date=2026-11-19")).body).toMatchObject({ signups: 1, vendor_signups: 1, activations: 0 });
  });

  it("counts the 'How did you hear about us?' answers of buyers and vendors; the free-text note never appears", async () => {
    await account("2026-11-20T08:00:00Z", { signupMethod: "email", heardFrom: "FOUNDER", passwordHash: "x" });
    await account("2026-11-20T08:30:00Z", { signupMethod: "email", heardFrom: "FOUNDER", passwordHash: "x" });
    await account("2026-11-20T09:00:00Z", { signupMethod: "email", heardFrom: "OTHER", heardFromDetail: "08031234567 told me", passwordHash: "x" });
    await account("2026-11-20T09:30:00Z", { signupMethod: "vendor", heardFrom: "SEARCH" }); // a vendor-form account: counted once, via its vendor profile
    await vendor("+234 803 000 0011", "2026-11-20T10:00:00Z", false, { heardFrom: "FOUNDER" });
    await vendor("+234 803 000 0012", "2026-11-20T10:30:00Z", false, { heardFrom: "SOCIAL", heardFromDetail: "ignored" });
    await vendor("+234 803 000 0013", "2026-11-20T11:00:00Z"); // skipped the question
    await vendor("+234 803 000 0014", "2026-11-20T11:30:00Z", true, { heardFrom: "FOUNDER" }); // demo vendors are never counted
    const r = await get("?date=2026-11-20");
    expect(r.body.signups_by_heard_from).toEqual({ founder: 3, other: 1, social: 1, unknown: 1 });
    expect(JSON.stringify(r.body)).not.toMatch(/08031234567|told me|ignored/);
    expect(r.body).toMatchObject({ signups: 3, vendor_signups: 3 });
  });

  it("counts sign-ups per post (utm_content), campaign and creator ref, for buyers and vendors", async () => {
    await account("2026-11-20T08:00:00Z", { signupMethod: "email", utmSource: "x", utmCampaign: "nov-launch", utmContent: "post-41", ref: "ada-creates", passwordHash: "x" });
    await account("2026-11-20T09:00:00Z", { signupMethod: "google", googleSub: "g-ref", utmContent: "post-41", ref: "ada-creates" });
    await account("2026-11-20T10:00:00Z", { signupMethod: "email", utmContent: "post-42", ref: "chidi01", passwordHash: "x" });
    await account("2026-11-20T11:00:00Z", { signupMethod: "email", utmContent: "x".repeat(81), passwordHash: "x" }); // longer than 80: other
    await account("2026-11-20T12:00:00Z", { signupMethod: "vendor", utmContent: "post-41", ref: "ada-creates" }); // vendor form: not a buyer
    await vendor("+234 803 000 0011", "2026-11-20T10:00:00Z", false, { utmContent: "post-41", ref: "ada-creates" });
    await vendor("+234 803 000 0012", "2026-11-20T11:00:00Z", false, { utmContent: "post-50" });
    await vendor("+234 803 000 0013", "2026-11-20T11:00:00Z", true, { utmContent: "post-41", ref: "ada-creates" }); // demo: not counted

    const r = await get("?date=2026-11-20");
    expect(r.body).toMatchObject({
      signups: 4,
      signups_by_content: { "post-41": 2, "post-42": 1, other: 1 },
      signups_by_campaign: { "nov-launch": 1, unknown: 3 },
      signups_by_ref: { "ada-creates": 2, chidi01: 1, unknown: 1 },
      vendor_signups: 2,
      vendor_signups_by_ref: { "ada-creates": 1, unknown: 1 },
      vendor_signups_by_content: { "post-41": 1, "post-50": 1 },
      revenue_by_ref_minor: {},
    });
  });

  it("revenue_by_ref_minor stays {} in test mode, even with a paid order from a referred buyer", async () => {
    const real = await makeOrderFixture({ amountKobo: 126_000_000n });
    await db().account.create({ data: { email: "ref-payer@example.com", name: "Payer", buyerId: real.request.buyerId, signupMethod: "email", ref: "ada-creates" } });
    await fundOrder(real.order.id, 126_000_000n);
    const today = yesterdayInLagos(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const r = await get(`?date=${today}`);
    expect(r.body).toMatchObject({ payments_mode: "test", purchases: 1, revenue_by_ref_minor: {} });
  });

  it("counts purchases on the day the pay-in succeeded (order reached HELD), real orders only, in kobo", async () => {
    const real = await makeOrderFixture({ amountKobo: 126_000_000n });
    const buyerAccount = await db().account.create({ data: { email: "payer@example.com", name: "Payer", buyerId: real.request.buyerId, signupMethod: "email" } });
    await fundOrder(real.order.id, 126_000_000n);
    const demo = await makeOrderFixture({ amountKobo: 50_000_000n });
    await db().request.update({ where: { id: demo.request.id }, data: { isDemo: true } });
    await fundOrder(demo.order.id, 50_000_000n);
    const unpaid = await makeOrderFixture({ amountKobo: 70_000_000n });
    expect(unpaid.order.status).toBe("CREATED");

    const today = yesterdayInLagos(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const r = await get(`?date=${today}`);
    expect(r.body).toMatchObject({ purchases: 1, revenue_minor: 126_000_000, totals: { paying_customers: 1 } });
    expect(r.text).not.toContain(buyerAccount.id);
  });

  it("never carries personal data: aggregates only, the exact contract keys", async () => {
    const a = await account("2026-11-20T10:00:00Z", { signupMethod: "email", utmSource: "x", passwordHash: "x", phone: "+234 803 111 2222" });
    await request(a.buyerId, "2026-11-20T11:00:00Z");
    const r = await get("?date=2026-11-20");
    for (const secret of [a.email, a.name, a.id, a.buyerId, "+234", "passwordHash"]) expect(r.text).not.toContain(secret);
    expect(Object.keys(r.body).sort()).toEqual(
      [
        "product", "date", "timezone", "signups", "signups_by_method", "signups_by_source", "signups_by_content", "signups_by_campaign",
        "signups_by_ref", "signups_by_heard_from", "vendor_signups", "vendor_signups_by_ref", "vendor_signups_by_content", "activations", "activation_definition",
        "purchases", "revenue_minor", "revenue_by_ref_minor", "currency", "payments_mode", "totals", "generated_at",
      ].sort(),
    );
    expect(Object.keys(r.body.totals as object).sort()).toEqual(["activated_users", "paying_customers", "users", "vendors"]);
  });
});

describe("sign-up keeps the first touch", () => {
  it("email sign-up saves the pai_ft cookie on the account and flags GA's sign_up event", async () => {
    const res = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "other=1; pai_ft=s%3Dinstagram%26m%3Dsocial%26c%3Dlaunch" },
        body: JSON.stringify(signupBody({ email: "touch@example.com", heardFrom: "FRIEND" })),
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(201);
    expect(res.headers.getSetCookie().some((c) => c.startsWith("pai_signup=email;") && !c.includes("HttpOnly"))).toBe(true);
    const a = await db().account.findUniqueOrThrow({ where: { email: "touch@example.com" } });
    expect(a).toMatchObject({ signupMethod: "email", utmSource: "instagram", utmMedium: "social", utmCampaign: "launch", utmContent: null, ref: null, referrerHost: null, heardFrom: "FRIEND" });
  });

  it("email sign-up saves utm_content and the creator ref", async () => {
    const res = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "pai_ft=s%3Dx%26c%3Dnov-launch%26t%3Dpost-41%26f%3Dada-creates" },
        body: JSON.stringify(signupBody({ email: "post@example.com" })),
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(201);
    const a = await db().account.findUniqueOrThrow({ where: { email: "post@example.com" } });
    expect(a).toMatchObject({ utmSource: "x", utmCampaign: "nov-launch", utmContent: "post-41", ref: "ada-creates" });
  });

  it("Founding Vendor registration saves the first touch on the vendor profile, with or without an account", async () => {
    const register = (body: Record<string, unknown>, cookie: string) =>
      registerPost(
        new Request("http://localhost:3000/api/vendors/register", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }),
        { params: Promise.resolve({}) },
      );
    const shop = { sells: "printing", city: "Owerri", rcNumber: "RC00000011", bankCode: "058", accountNumber: "0123456789", consent: true };
    const noAccount = await register({ ...shop, businessName: "Ref Prints", phone: "0803 555 0201", email: "ref@prints.example" }, "pai_ft=s%3Dx%26t%3Dpost-41%26f%3Dada-creates");
    expect(noAccount.status).toBe(201);
    expect(await db().vendorContact.findUniqueOrThrow({ where: { phone: "+234 803 555 0201" } })).toMatchObject({ utmSource: "x", utmContent: "post-41", ref: "ada-creates" });

    const withAccount = await register(
      { ...shop, businessName: "Post Prints", phone: "0803 555 0202", email: "post@prints.example", password: "a long and unusual passphrase 42" },
      "pai_ft=t%3Dpost-42%26f%3Dchidi01",
    );
    expect(withAccount.status).toBe(201);
    expect(await db().vendorContact.findUniqueOrThrow({ where: { phone: "+234 803 555 0202" } })).toMatchObject({ utmContent: "post-42", ref: "chidi01" });
    expect(await db().account.findUniqueOrThrow({ where: { email: "post@prints.example" } })).toMatchObject({ signupMethod: "vendor", utmContent: "post-42", ref: "chidi01" });
  });

  it("Google sign-up records its method and attribution; a returning Google sign-in changes nothing", async () => {
    const profile = { sub: "google-sub-growth", email: "g@example.com", name: "Gee" };
    const a = await signInWithGoogle(profile, { utmSource: null, utmMedium: null, utmCampaign: null, utmContent: "post-7", ref: "ada-creates", referrerHost: "x.com" });
    expect(a).toMatchObject({ signupMethod: "google", referrerHost: "x.com", utmContent: "post-7", ref: "ada-creates" });
    const again = await signInWithGoogle(profile, { utmSource: "later", utmMedium: null, utmCampaign: null, utmContent: "post-8", ref: "someone-else", referrerHost: null });
    expect(again).toMatchObject({ id: a.id, utmSource: null, utmContent: "post-7", ref: "ada-creates", referrerHost: "x.com" });
  });

  it("only the call that opens a Google account reports it as created (the GA sign_up event fires once)", async () => {
    const profile = { sub: "google-sub-created", email: "c@example.com", name: "Cee" };
    expect((await googleSignIn(profile)).created).toBe(true);
    expect((await googleSignIn(profile)).created).toBe(false);
  });
});
