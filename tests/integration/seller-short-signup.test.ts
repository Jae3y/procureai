import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { POST as quotePost } from "@/app/api/vendors/[token]/quote/route";
import { POST as registerPost } from "@/app/api/vendors/register/route";
import { db } from "@/lib/db";
import { signUp } from "@/lib/domain/accounts";
import { registerVendor, updateVendorProfile } from "@/lib/domain/vendor-profiles";
import { makeRequest, makeVendor } from "../helpers/factories";
import { useKoraDouble } from "../helpers/kora";

useKoraDouble();

type Json = { error?: { code: string; details?: { issues?: Array<{ path: string; message: string }> } }; id?: string };

const SHORT = {
  businessName: "Aba Wears",
  phone: "0803 777 0101",
  sells: "ankara, school uniforms",
  city: "Aba",
  email: "hello@abawears.example",
  consent: true,
};

async function register(body: Record<string, unknown>) {
  const res = await registerPost(
    new Request("http://localhost:3000/api/vendors/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    { params: Promise.resolve({}) },
  );
  return { status: res.status, body: (await res.json()) as Json };
}

async function postQuote(token: string, body: unknown) {
  const res = await quotePost(
    new Request(`http://localhost:3000/api/vendors/${token}/quote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ token }) },
  );
  return { status: res.status, body: (await res.json()) as Json };
}

async function sellerWithAccount() {
  const r = await registerVendor({ ...SHORT, consent: true });
  const created = await signUp({ name: "Ngozi Okafor", email: "ngozi.short@example.com", password: "a long unusual passphrase" });
  await db().account.update({ where: { id: created.id }, data: { vendorContactId: r.id } });
  await db().vendorContact.update({ where: { id: r.id }, data: { ownerAccountId: created.id } });
  return { contactId: r.id, account: await db().account.findUniqueOrThrow({ where: { id: created.id } }) };
}

const profileInput = (over: Record<string, unknown> = {}) => ({
  businessName: "Aba Wears",
  sells: "ankara, school uniforms",
  city: "Aba",
  rcNumber: "",
  ownerName: "Ngozi Okafor",
  email: "hello@abawears.example",
  ...over,
});

describe("registering a seller without payout details", () => {
  it("opens the business and the account, with no bank on file yet", async () => {
    const r = await register({ ...SHORT, password: "a long unusual passphrase" });
    expect(r.status).toBe(201);
    const c = await db().vendorContact.findUniqueOrThrow({ where: { phone: "+234 803 777 0101" } });
    expect(c).toMatchObject({ businessName: "Aba Wears", bankCode: null, accountNumber: null, ownerName: null });
    expect(c.registeredAt).toBeInstanceOf(Date);
    const a = await db().account.findUniqueOrThrow({ where: { email: "hello@abawears.example" } });
    expect(a).toMatchObject({ vendorContactId: c.id, intent: "SELL" });
  });

  it("treats blank payout fields the same as leaving them out", async () => {
    const r = await register({ ...SHORT, bankCode: "", accountNumber: "", ownerName: "", rcNumber: "", password: "a long unusual passphrase" });
    expect(r.status).toBe(201);
  });

  it("wants the bank and the account number together, and the name on the account when there is no CAC number", async () => {
    const onlyBank = await register({ ...SHORT, bankCode: "058" });
    expect(onlyBank.status).toBe(400);
    expect(onlyBank.body.error?.details?.issues?.some((i) => i.path === "accountNumber")).toBe(true);
    const onlyAccount = await register({ ...SHORT, accountNumber: "0123456789" });
    expect(onlyAccount.body.error?.details?.issues?.some((i) => i.path === "bankCode")).toBe(true);
    const noName = await register({ ...SHORT, bankCode: "058", accountNumber: "0123456789" });
    expect(noName.body.error?.details?.issues?.some((i) => i.path === "ownerName")).toBe(true);
    expect(await db().vendorContact.count()).toBe(0);
  });
});

describe("adding the payout account afterwards", () => {
  it("the first account takes effect straight away: no authenticator code, no 24-hour wait", async () => {
    const { contactId, account } = await sellerWithAccount();
    const r = await updateVendorProfile(account, profileInput({ bankCode: "058", accountNumber: "0123456789" }), async () => {
      throw new Error("no code should be asked for the first payout account");
    }, undefined);
    expect(r.bankChangeEffectiveAt).toBeNull();
    expect(await db().vendorContact.findUniqueOrThrow({ where: { id: contactId } })).toMatchObject({
      bankCode: "058",
      accountNumber: "0123456789",
      pendingBankCode: null,
      pendingAccountNumber: null,
    });
    expect(await db().notification.count({ where: { accountId: account.id, title: "Your payout account was added" } })).toBe(1);
  });

  it("changing an account that is already set still needs two-step sign-in", async () => {
    const { account } = await sellerWithAccount();
    await updateVendorProfile(account, profileInput({ bankCode: "058", accountNumber: "0123456789" }), async () => undefined, undefined);
    await expect(
      updateVendorProfile(account, profileInput({ bankCode: "058", accountNumber: "9999999999" }), async () => undefined, undefined),
    ).rejects.toMatchObject({ code: "two_step_required" });
  });

  it("saving the profile with the bank fields blank never clears or changes the account", async () => {
    const { contactId, account } = await sellerWithAccount();
    await updateVendorProfile(account, profileInput({ bankCode: "058", accountNumber: "0123456789" }), async () => undefined, undefined);
    await updateVendorProfile(account, profileInput({ city: "Umuahia", bankCode: "", accountNumber: "" }), async () => undefined, undefined);
    expect(await db().vendorContact.findUniqueOrThrow({ where: { id: contactId } })).toMatchObject({ city: "Umuahia", bankCode: "058", accountNumber: "0123456789" });
  });
});

describe("a registered seller with no payout details who is asked for a quote", () => {
  async function invitedWithoutPayout(token: string) {
    const r = await registerVendor({ ...SHORT, consent: true });
    const request = await makeRequest();
    await db().request.update({ where: { id: request.id }, data: { status: "COLLECTING" } });
    const vendor = await makeVendor(request.id, { label: "Vendor A" });
    await db().vendor.update({
      where: { id: vendor.id },
      data: { contactId: r.id, name: null, rcNumber: null, bankCode: null, accountNumber: null, email: null, inviteTokenHash: createHash("sha256").update(token).digest("hex") },
    });
    return { contactId: r.id };
  }

  it("is asked for the business and payout details with the quote, and the profile is not changed by a quote link", async () => {
    const token = "invite-short-signup-1";
    const { contactId } = await invitedWithoutPayout(token);
    const reply = "I can do it at N12,000 each, 50% upfront, ready in 3 days.";

    const without = await postQuote(token, { reply });
    expect(without.status).toBe(400);

    const withDetails = await postQuote(token, {
      reply,
      businessName: "Aba Wears",
      rcNumber: "RC00000011",
      bankCode: "058",
      accountNumber: "0123456789",
      email: "hello@abawears.example",
      consent: true,
    });
    expect(withDetails.status).toBe(201);
    // Anyone holding the invite link could type a bank account here, so it is used for this quote only.
    expect(await db().vendorContact.findUniqueOrThrow({ where: { id: contactId } })).toMatchObject({ bankCode: null, accountNumber: null });
  });
});
