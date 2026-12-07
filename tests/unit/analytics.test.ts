import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsAllowed, consentCookie, parseConsent, posthogHost, posthogKey, posthogUiHost } from "@/lib/analytics/consent";
import { ALLOWED_PROPERTIES, attributionProps, buildPayload, EVENTS, eventUuid, heardFromProps, isBuyerAccount, paymentEventName } from "@/lib/analytics/events";
import { redactPathname, redactUrl, sanitizeProperties } from "@/lib/analytics/redact";
import { analyticsServerEnabled, captureBatch } from "@/lib/analytics/server";
import { GoogleAnalytics } from "@/components/google-analytics";
import { beforeSend, POSTHOG_CONFIG } from "@/lib/analytics/client";
import { sweepAnalytics } from "@/lib/analytics/sweep";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ACCOUNT_ID = "cmabc123def456ghi789jkl0m";
const AT = new Date("2027-01-05T10:00:00Z");

describe("consent gating", () => {
  it("is 'not asked' until the cookie says granted or denied, and only granted lets analytics run", () => {
    expect(parseConsent(undefined)).toBeNull();
    expect(parseConsent("a=b; pai_consent=maybe")).toBeNull();
    expect(parseConsent("a=b; pai_consent=granted; c=d")).toBe("granted");
    expect(parseConsent("pai_consent=denied")).toBe("denied");
    expect(analyticsAllowed(true, "")).toBe(false);
    expect(analyticsAllowed(true, "pai_consent=denied")).toBe(false);
    expect(analyticsAllowed(false, "pai_consent=granted")).toBe(false); // nothing configured: nothing to run
    expect(analyticsAllowed(true, "pai_consent=granted")).toBe(true);
  });

  it("writes a first-party, script-readable cookie that lasts about six months", () => {
    const c = consentCookie("granted", true);
    expect(c).toMatch(/^pai_consent=granted; Path=\/; SameSite=Lax; Max-Age=15552000; Secure$/);
    expect(c).not.toMatch(/HttpOnly/); // the banner and the page script must be able to read it
    expect(parseConsent(c)).toBe("granted");
  });

  it("loads the Google Analytics tag only with an id AND consent", () => {
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST123");
    expect(GoogleAnalytics({ consented: false })).toBeNull();
    expect(GoogleAnalytics({ consented: true })).not.toBeNull();
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "");
    expect(GoogleAnalytics({ consented: true })).toBeNull();
  });

  it("never turns on replay, autocapture or surveys, and does not capture pageviews by itself", () => {
    expect(POSTHOG_CONFIG).toMatchObject({ autocapture: false, capture_pageview: false, disable_session_recording: true, disable_surveys: true, person_profiles: "identified_only" });
  });
});

describe("inert without keys", () => {
  it("has no key, a default host, and does nothing", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "");
    expect(posthogKey()).toBe("");
    expect(posthogHost()).toBe("https://eu.i.posthog.com");
    expect(analyticsServerEnabled()).toBe(false);
    const fetchImpl = vi.fn();
    expect(await captureBatch([buildPayload("request_created", ACCOUNT_ID, "r1", AT)], fetchImpl as unknown as typeof fetch)).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    // The sweep returns before it touches the database (the unit project has none running).
    expect(await sweepAnalytics(new Date(), fetchImpl as unknown as typeof fetch)).toEqual({ sent: 0, skipped: "off" });
    expect(fetchImpl).not.toHaveBeenCalled();
    const { startAnalytics } = await import("@/lib/analytics/client");
    expect(await startAnalytics(ACCOUNT_ID)).toBeNull();
  });

  it("accepts a custom https host, ignores anything else", () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com/");
    expect(posthogHost()).toBe("https://us.i.posthog.com");
    expect(posthogUiHost()).toBe("https://us.posthog.com");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "http://insecure.example");
    expect(posthogHost()).toBe("https://eu.i.posthog.com");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "not a url");
    expect(posthogHost()).toBe("https://eu.i.posthog.com");
  });

  it("sends one batch to the configured host with the key, and survives a failing network", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test_key");
    const ok = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    expect(await captureBatch([buildPayload("request_created", ACCOUNT_ID, "r1", AT)], ok as unknown as typeof fetch)).toBe(true);
    const [url, init] = ok.mock.calls[0] as [string, { body: string }];
    expect(url).toBe("https://eu.i.posthog.com/batch/");
    expect(posthogUiHost()).toBe("https://eu.posthog.com");
    expect(JSON.parse(init.body).api_key).toBe("phc_test_key");
    const boom = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await captureBatch([buildPayload("request_created", ACCOUNT_ID, "r1", AT)], boom as unknown as typeof fetch)).toBe(false);
  });
});

describe("payloads carry no personal data", () => {
  const forbidden = {
    email: "ada@example.com",
    phone: "+2348031234567",
    name: "Ada Okafor",
    address: "12 Market Road, Owerri",
    bank: "Wema 0123456789",
    accountNumber: "0123456789",
    item: "500 branded notebooks",
    rawText: "I need 500 notebooks delivered to Owerri",
    $email: "ada@example.com",
  };
  const PII = /@|\+?234|\b0[789][01]\d{7,8}\b|Okafor|Owerri|notebook|Wema|\d{10}/i;

  it("drops every property that is not on the allowed list", () => {
    for (const event of EVENTS) {
      const p = buildPayload(event, ACCOUNT_ID, "e1", AT, { ...forbidden, ...attributionProps({ utmSource: "x", ref: "creator-1" }), order_id: "ord_abcdefgh" } as never);
      const json = JSON.stringify(p);
      expect(json).not.toMatch(PII);
      for (const key of Object.keys(p.properties)) expect(key === "$geoip_disable" || (ALLOWED_PROPERTIES as readonly string[]).includes(key)).toBe(true);
    }
  });

  it("sends heard_from as a short tag, never the free-text note", () => {
    expect(heardFromProps("FOUNDER")).toEqual({ heard_from: "founder" });
    expect(heardFromProps(null)).toEqual({});
    expect(heardFromProps("Ada, 08031234567")).toEqual({});
    const p = buildPayload("buyer_signup_completed", ACCOUNT_ID, ACCOUNT_ID, AT, { ...heardFromProps("SOCIAL"), heardFromDetail: "a radio show" } as never);
    expect(p.properties).toMatchObject({ heard_from: "social" });
    expect(JSON.stringify(p)).not.toMatch(/radio/);
  });

  it("identifies by internal id only: an email, phone or name is refused as an id", () => {
    for (const bad of ["ada@example.com", "+2348031234567", "Ada Okafor", "", "x"]) {
      expect(() => buildPayload("activated", bad, "e1", AT)).toThrow(/internal id/);
    }
    expect(buildPayload("activated", ACCOUNT_ID, "e1", AT).distinct_id).toBe(ACCOUNT_ID);
  });

  it("attaches first-touch tags to sign-up events, and only the ones that exist", () => {
    const attr = { utmSource: "x", utmMedium: "social", utmCampaign: "launch", utmContent: "post-42", ref: "creator-1", referrerHost: "t.co" };
    const p = buildPayload("buyer_signup_completed", ACCOUNT_ID, ACCOUNT_ID, AT, { ...attributionProps(attr), method: "email" });
    expect(p.properties).toMatchObject({ utm_source: "x", utm_medium: "social", utm_campaign: "launch", utm_content: "post-42", ref: "creator-1", method: "email" });
    expect(p.properties).not.toHaveProperty("referrerHost");
    expect(buildPayload("buyer_signup_completed", ACCOUNT_ID, ACCOUNT_ID, AT, attributionProps({ utmSource: null, ref: null })).properties).not.toHaveProperty("utm_source");
  });

  it("gives the same fact the same uuid, so PostHog stores it once", () => {
    expect(eventUuid("activated", "a1")).toBe(eventUuid("activated", "a1"));
    expect(eventUuid("activated", "a1")).not.toBe(eventUuid("request_created", "a1"));
    expect(eventUuid("activated", "a1")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("cleans browser events: no query string, fragment, link token, id or personal field leaves the page", () => {
    const out = sanitizeProperties({
      $current_url: "https://procureai.com.ng/v/AbCdEf123456789?email=ada@example.com&utm_source=x#frag",
      $referrer: "https://www.google.com/search?q=ada+okafor",
      $pathname: "/orders/cmabc123def456ghi789jkl0m",
      email: "ada@example.com",
      $set: { email: "ada@example.com" },
      utm_source: "x",
      $browser: "Chrome",
    });
    expect(out.$current_url).toBe("https://procureai.com.ng/v/[link]");
    expect(out.$referrer).toBe("https://www.google.com/search");
    expect(out.$pathname).toBe("/orders/[link]");
    expect(out).not.toHaveProperty("email");
    expect(out).not.toHaveProperty("$set");
    expect(out).toMatchObject({ utm_source: "x", $browser: "Chrome" });
    expect(JSON.stringify(out)).not.toMatch(/ada|okafor|@/i);
    expect(redactPathname("/blog/some-post")).toBe("/blog/some-post");
    expect(redactPathname("/market/cmabc123def456ghi789jkl0m")).toBe("/market/[id]");
    expect(redactUrl("not a url")).toBe("");
    const sent = beforeSend({ event: "$pageview", properties: { $current_url: "https://procureai.com.ng/x?token=secret" } } as never);
    expect(JSON.stringify(sent)).not.toContain("secret");
  });
});

describe("the browser keeps PostHog's own project token", () => {
  it("does not strip properties.token (PostHog drops any event without it) but still strips tokens from URLs", () => {
    const sent = beforeSend({ event: "$pageview", properties: { token: "phc_projecttoken", $current_url: "https://procureai.com.ng/v/abc123?token=secret" } } as never);
    expect(sent?.properties).toMatchObject({ token: "phc_projecttoken" });
    expect(JSON.stringify(sent)).not.toContain("secret");
  });
});

describe("test payments never count as revenue", () => {
  it("files live money as payment_completed and everything else as payment_completed_test", () => {
    expect(paymentEventName("live")).toBe("payment_completed");
    expect(paymentEventName("test")).toBe("payment_completed_test");
    const live = buildPayload(paymentEventName("live"), ACCOUNT_ID, "o1", AT, { order_id: "o1", amount_minor: 500_000, currency: "NGN", payments_mode: "live" });
    const test = buildPayload(paymentEventName("test"), ACCOUNT_ID, "o1", AT, { order_id: "o1", amount_minor: 500_000, currency: "NGN", payments_mode: "test" });
    expect(live.event).toBe("payment_completed");
    expect(test.event).toBe("payment_completed_test");
    expect(test.uuid).not.toBe(live.uuid); // a different event, never merged with a live one
  });
});

describe("activation matches the growth-stats definition", () => {
  it("counts buyer accounts, and not accounts opened by the vendor registration form", () => {
    const base = { signupMethod: null, vendorContactId: null, googleSub: null, intent: "BUY" as string | null };
    expect(isBuyerAccount({ ...base, signupMethod: "email" })).toBe(true);
    expect(isBuyerAccount({ ...base, signupMethod: "google", googleSub: "g1" })).toBe(true);
    expect(isBuyerAccount({ ...base, signupMethod: "vendor", vendorContactId: "vc1" })).toBe(false);
    // Before signupMethod was kept: a vendor-form account had a vendor profile, no Google id and no "buy/sell" answer.
    expect(isBuyerAccount({ signupMethod: null, vendorContactId: "vc1", googleSub: null, intent: null })).toBe(false);
    expect(isBuyerAccount({ signupMethod: null, vendorContactId: "vc1", googleSub: null, intent: "SELL" })).toBe(true);
    expect(isBuyerAccount({ signupMethod: null, vendorContactId: null, googleSub: null, intent: null })).toBe(true);
  });
});
