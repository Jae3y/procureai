import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { signUp } from "@/lib/domain/accounts";
import { registerVendor } from "@/lib/domain/vendor-profiles";
import { resetEnvCache } from "@/lib/env";
import { dueLifecycleEmails, runLifecycle, sendWelcomeNow, unsubscribe, unsubscribeUrl } from "@/lib/notify/lifecycle";
import { nudgeDraft, type OnboardingContext, tipsDraft, welcomeDraft } from "@/lib/notify/onboarding";
import { renderEmail } from "@/lib/notify/email-template";
import { makeRequest } from "../helpers/factories";

const DAY = 86_400_000;
const PASSWORD = "a long and unusual passphrase";
let n = 0;
type Sent = { to: string[]; subject: string; headers?: Record<string, string>; text: string };
let sent: Sent[] = [];

function setEnv(vars: Record<string, string>) {
  Object.assign(process.env, vars);
  resetEnvCache();
}

beforeEach(() => {
  sent = [];
  setEnv({ RESEND_API_KEY: "re_test_key", LIFECYCLE_EMAILS: "true" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body) as Sent);
      return new Response(JSON.stringify({ id: "x" }), { status: 200 });
    }),
  );
});
afterEach(() => {
  setEnv({ RESEND_API_KEY: "", LIFECYCLE_EMAILS: "false" });
  vi.unstubAllGlobals();
});

/** 8 a.m. Lagos. */
const MORNING = () => {
  const d = new Date();
  d.setUTCHours(7, 0, 0, 0);
  return d;
};

async function buyer(opts: { ageDays?: number; consent?: boolean; verified?: boolean; intent?: "BUY" | "SELL" | "BOTH" } = {}) {
  n += 1;
  const a = await signUp({ name: "Ada Obi", email: `onb${n}@example.com`, password: PASSWORD, intent: opts.intent ?? "BUY" });
  return db().account.update({
    where: { id: a.id },
    data: {
      createdAt: new Date(MORNING().getTime() - (opts.ageDays ?? 0) * DAY),
      marketingConsentAt: opts.consent ? new Date() : null,
      emailVerifiedAt: opts.verified === false ? null : new Date(),
    },
  });
}

async function vendor(opts: { ageDays?: number; consent?: boolean } = {}) {
  n += 1;
  const contact = await registerVendor({
    businessName: `Bright Prints ${n} Ltd`,
    phone: `0803 555 ${String(2000 + n)}`,
    sells: "printing",
    city: "Calabar",
    rcNumber: "RC00000011",
    bankCode: "058",
    accountNumber: "0123456789",
    email: `vend${n}@example.com`,
    consent: true,
  });
  const a = await signUp({ name: contact.businessName, email: `vend${n}@example.com`, password: PASSWORD, signupMethod: "vendor" });
  const account = await db().account.update({
    where: { id: a.id },
    data: {
      vendorContactId: contact.id,
      createdAt: new Date(MORNING().getTime() - (opts.ageDays ?? 0) * DAY),
      marketingConsentAt: opts.consent ? new Date() : null,
      emailVerifiedAt: new Date(),
    },
  });
  return { account, contact };
}

const onboardingSent = (email?: string) => sent.filter((m) => !m.subject.startsWith("Confirm your email") && (!email || m.to[0] === email));
const kindsDue = async (accountId: string, at = MORNING()) => (await dueLifecycleEmails(at)).filter((d) => d.account.id === accountId).map((d) => d.draft.kind);

describe("onboarding emails: the switch", () => {
  it("does nothing while LIFECYCLE_EMAILS is off: the older welcome is sent as before", async () => {
    setEnv({ LIFECYCLE_EMAILS: "false" });
    const a = await buyer({ ageDays: 1 });
    expect(await sendWelcomeNow(a.id)).toBe("off");
    expect(await kindsDue(a.id)).toEqual(["welcome"]);
    const nudgeAge = await buyer({ ageDays: 3 });
    expect(await kindsDue(nudgeAge.id)).not.toContain("onboard_nudge");
  });

  it("does nothing without an email provider, even when switched on", async () => {
    setEnv({ RESEND_API_KEY: "" });
    const a = await buyer();
    expect(await sendWelcomeNow(a.id)).toBe("off");
  });
});

describe("onboarding emails: who gets which", () => {
  it("a new buyer gets the buyer welcome straight away, signed by the team", async () => {
    const a = await buyer();
    expect(await sendWelcomeNow(a.id)).toBe("sent");
    const [m] = onboardingSent(a.email);
    expect(m?.subject).toBe("glad you're here, Ada");
    expect(m?.text).toContain("tell us what you need in one sentence");
    expect(m?.text).toContain("/buy");
    expect(m?.text).toContain("The ProcureAI team");
    expect(m?.text).toContain("test mode"); // tests run with a test Kora key
  });

  it("is always signed by the team, even if someone sets a founder name in the environment", async () => {
    Object.assign(process.env, { FOUNDER_FIRST_NAME: "Jackson" });
    resetEnvCache();
    const a = await buyer();
    await sendWelcomeNow(a.id);
    delete process.env.FOUNDER_FIRST_NAME;
    const text = onboardingSent(a.email)[0]?.text ?? "";
    expect(text).toContain("The ProcureAI team");
    expect(text).not.toContain("Jackson");
  });

  it("buyers and vendors get different welcomes, each with the perks that are true for them", async () => {
    const b = await buyer();
    const { account: v } = await vendor();
    await sendWelcomeNow(b.id);
    await sendWelcomeNow(v.id);
    const buyerText = onboardingSent(b.email)[0]?.text ?? "";
    const vendorText = onboardingSent(v.email)[0]?.text ?? "";
    expect(buyerText).toContain("checked against CAC records");
    expect(buyerText).toContain("side by side");
    expect(buyerText).toContain("two stages");
    expect(buyerText).not.toContain("QR code");
    expect(vendorText).toContain("QR code");
    expect(vendorText).toContain("nobody can pay to rank above you");
    expect(vendorText).toContain("Founding Vendor badge");
    expect(vendorText).toContain("no seller fees for your first 6 months once fees start");
    expect(vendorText).toContain("30%");
    expect(vendorText).not.toContain("side by side");
  });

  it("a registered vendor gets the vendor welcome with their Founding Vendor number, and no 'Hi Bright' from the business name", async () => {
    const { account, contact } = await vendor();
    await sendWelcomeNow(account.id);
    const [m] = onboardingSent(account.email);
    expect(m?.subject).toBe(`you're Founding Vendor #${contact.foundingNumber}, welcome`);
    expect(m?.text).toContain("add one product");
    expect(m?.text).toContain("Hello,");
    expect(m?.text).not.toContain("Hi Bright");
  });

  it("someone who signed up to sell but hasn't registered a business is pointed at the registration form", async () => {
    const a = await buyer({ intent: "SELL" });
    await sendWelcomeNow(a.id);
    const [m] = onboardingSent(a.email);
    expect(m?.text).toContain("/vendors/join");
    expect(m?.text).toContain("Founding Vendor badge");
    expect(m?.text).toContain("no seller fees for their first 6 months once fees start");
  });

  it("a buyer who hasn't posted a request gets one nudge on day 2 to 4, not before and not after", async () => {
    const early = await buyer({ ageDays: 1 });
    const due = await buyer({ ageDays: 3 });
    const late = await buyer({ ageDays: 5 });
    await db().lifecycleEmail.createMany({ data: [early, due, late].map((a) => ({ accountId: a.id, kind: "onboard_welcome" })) });
    expect(await kindsDue(early.id)).toEqual([]);
    expect(await kindsDue(due.id)).toEqual(["onboard_nudge"]);
    expect(await kindsDue(late.id)).toEqual([]);
  });

  it("skips the nudge once the buyer has posted a real request, but a demo request doesn't count", async () => {
    const posted = await buyer({ ageDays: 3 });
    await makeRequest(posted.buyerId);
    const demoOnly = await buyer({ ageDays: 3 });
    const demo = await makeRequest(demoOnly.buyerId);
    await db().request.update({ where: { id: demo.id }, data: { isDemo: true } });
    await db().lifecycleEmail.createMany({ data: [posted, demoOnly].map((a) => ({ accountId: a.id, kind: "onboard_welcome" })) });
    expect(await kindsDue(posted.id)).toEqual([]);
    expect(await kindsDue(demoOnly.id)).toEqual(["onboard_nudge"]);
  });

  it("a vendor is nudged to add a product until they list one", async () => {
    const { account, contact } = await vendor({ ageDays: 3 });
    await db().lifecycleEmail.create({ data: { accountId: account.id, kind: "onboard_welcome" } });
    const due = await dueLifecycleEmails(MORNING());
    const mine = due.find((d) => d.account.id === account.id);
    expect(mine?.draft.kind).toBe("onboard_nudge");
    expect(mine?.draft.subject).toContain("has no products");

    await db().listing.create({ data: { contactId: contact.id, title: "A5 flyers", description: "Full colour, 500 per pack", category: "printing", unit: "pack" } });
    expect(await kindsDue(account.id)).toEqual([]);
  });

  it("tips go on day 5 to 8, only to people who ticked 'news and tips' and confirmed their email", async () => {
    const yes = await buyer({ ageDays: 6, consent: true });
    const noConsent = await buyer({ ageDays: 6, consent: false });
    const unverified = await buyer({ ageDays: 6, consent: true, verified: false });
    await db().lifecycleEmail.createMany({ data: [yes, noConsent, unverified].map((a) => ({ accountId: a.id, kind: "onboard_welcome" })) });
    expect(await kindsDue(yes.id)).toEqual(["onboard_tips"]);
    expect(await kindsDue(noConsent.id)).toEqual([]);
    expect(await kindsDue(unverified.id)).toEqual([]);

    await runLifecycle(MORNING(), { force: true });
    const [m] = onboardingSent(yes.email);
    expect(m?.subject).toBe("before you pick a quote");
    expect(m?.text).toContain("delivery code");
  });

  it("a vendor's tips are about winning a first order", async () => {
    const { account } = await vendor({ ageDays: 6, consent: true });
    await db().lifecycleEmail.create({ data: { accountId: account.id, kind: "onboard_welcome" } });
    const d = (await dueLifecycleEmails(MORNING())).find((x) => x.account.id === account.id);
    expect(d?.draft.subject).toBe("getting your first order on ProcureAI");
  });

  it("a late welcome is caught by the daily pass, and anyone who had the older welcome isn't welcomed twice", async () => {
    const missed = await buyer({ ageDays: 1 });
    const hadOld = await buyer({ ageDays: 1 });
    await db().lifecycleEmail.create({ data: { accountId: hadOld.id, kind: "welcome" } });
    expect(await kindsDue(missed.id)).toEqual(["onboard_welcome"]);
    expect(await kindsDue(hadOld.id)).toEqual([]);
    expect(await sendWelcomeNow(hadOld.id)).toBe("duplicate");
  });
});

describe("onboarding emails: payment mode and intent", () => {
  it("says 'test mode' by the provider that takes payments: a live Paystack key means no test-mode line, even with a Kora test key", async () => {
    const a = await buyer();
    const keys = { PAYMENT_PROVIDER: "paystack", PAYSTACK_SECRET_KEY: "sk_live_abc123", PAYSTACK_PUBLIC_KEY: "pk_live_abc123", DEMO_MODE: "false", ADMIN_TOKEN: "x".repeat(32) };
    const before = Object.fromEntries(Object.keys(keys).map((k) => [k, process.env[k]]));
    try {
      Object.assign(process.env, keys);
      resetEnvCache();
      await sendWelcomeNow(a.id);
    } finally {
      for (const [k, v] of Object.entries(before)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      resetEnvCache();
    }
    expect(onboardingSent(a.email)[0]?.text ?? "").not.toContain("no real money moves");
  });

  it("someone who ticked 'both' gets the buyer welcome plus the way to register a business", async () => {
    const a = await buyer({ intent: "BOTH" });
    await sendWelcomeNow(a.id);
    const text = onboardingSent(a.email)[0]?.text ?? "";
    expect(text).toContain("/buy");
    expect(text).toContain("/vendors/join");
  });

  it("never states a count of remaining Founding Vendor spots, which can change before the email is read", async () => {
    const a = await buyer({ intent: "SELL" });
    await sendWelcomeNow(a.id);
    expect(onboardingSent(a.email)[0]?.text ?? "").not.toMatch(/\d+ of those are still free/);
  });
});

describe("onboarding emails: unsubscribe", () => {
  it("every nudge and tip carries a one-click unsubscribe, and using it stops the rest of the sequence", async () => {
    const a = await buyer({ ageDays: 3, consent: true });
    await db().lifecycleEmail.create({ data: { accountId: a.id, kind: "onboard_welcome" } });
    await runLifecycle(MORNING(), { force: true });
    const [nudge] = onboardingSent(a.email);
    expect(nudge?.headers?.["List-Unsubscribe"]).toContain("/unsubscribe?t=");
    expect(nudge?.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(nudge?.text).toContain("/unsubscribe?t=");

    const token = decodeURIComponent(unsubscribeUrl(a.id).split("t=")[1] ?? "");
    expect(await unsubscribe(token)).toBe(true);
    // Three days on, they'd be due tips: nothing goes.
    const later = new Date(MORNING().getTime() + 3 * DAY);
    expect(await kindsDue(a.id, later)).toEqual([]);
  });

  it("someone who switched emails off before sign-up's welcome went gets no welcome either", async () => {
    const a = await buyer();
    await db().account.update({ where: { id: a.id }, data: { emailsOffAt: new Date() } });
    expect(await sendWelcomeNow(a.id)).toBe("off");
    expect(await kindsDue(a.id)).toEqual([]);
  });
});

describe("onboarding emails: never twice", () => {
  it("the welcome goes once, however many times it's triggered, including at the same instant", async () => {
    const a = await buyer();
    const results = await Promise.all([sendWelcomeNow(a.id), sendWelcomeNow(a.id), sendWelcomeNow(a.id)]);
    expect(results.filter((r) => r === "sent")).toHaveLength(1);
    await runLifecycle(MORNING(), { force: true });
    expect(onboardingSent(a.email)).toHaveLength(1);
  });

  it("a nudge is sent once across daily passes", async () => {
    const a = await buyer({ ageDays: 2.5 });
    await db().lifecycleEmail.create({ data: { accountId: a.id, kind: "onboard_welcome" } });
    await runLifecycle(MORNING(), { force: true });
    await runLifecycle(new Date(MORNING().getTime() + DAY), { force: true });
    expect(onboardingSent(a.email).map((m) => m.subject)).toEqual(["still looking for a supplier?"]);
  });

  it("if the provider refuses, the step is freed so the next pass can try again", async () => {
    const a = await buyer();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    expect(await sendWelcomeNow(a.id)).toBe("failed");
    expect(await db().lifecycleEmail.count({ where: { accountId: a.id } })).toBe(0);
  });
});

describe("onboarding emails: the words", () => {
  const base = { account: { id: "a", name: "Ada Obi", signupMethod: "email", intent: null }, activated: false, base: "https://procureai.com.ng" } as const;
  const contexts: OnboardingContext[] = [];
  for (const testMode of [true, false]) {
    contexts.push({ ...base, audience: "buyer", business: null, foundingSpotsLeft: 0, testMode });
    contexts.push({ ...base, audience: "vendor", business: { name: "Bright Prints Ltd", foundingNumber: 7, ownerName: null }, foundingSpotsLeft: 0, testMode });
    contexts.push({ ...base, audience: "vendor", business: { name: "Bright Prints Ltd", foundingNumber: null, ownerName: "Bright Eze" }, foundingSpotsLeft: 0, testMode });
    contexts.push({ ...base, audience: "vendor", business: null, foundingSpotsLeft: 42, testMode });
  }
  const all = contexts.flatMap((c) => [welcomeDraft(c), nudgeDraft(c), tipsDraft(c)].map((d) => ({ c, d, text: `${d.subject}
${renderEmail(d.content).text}` })));

  it("has no dashes, no banned promises and no AI filler", () => {
    for (const { text } of all) {
      expect(text).not.toMatch(/[–—]/);
      expect(text).not.toMatch(/escrow|guarantee|insured|insurance|hold(s|ing)? (your )?(funds|money)|held/i);
      expect(text).not.toMatch(/delve|seamless|leverage|unlock|elevate|empower|game-changer|robust|streamline|journey/i);
      expect((text.match(/!/g) ?? []).length).toBeLessThanOrEqual(1);
    }
  });

  it("has one link, and any email about paying says no real money moves while payments are in test mode", () => {
    for (const { c, d, text } of all) {
      expect(d.content.button).toBeDefined();
      expect(d.content.paragraphs.join(" ")).not.toMatch(/https?:/);
      if (/pay/i.test(d.content.paragraphs.join(" ")) && c.testMode) expect(text).toContain("no real money moves yet");
      if (!c.testMode) expect(text).not.toContain("test mode");
    }
  });
});
