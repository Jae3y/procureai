import { describe, expect, it } from "vitest";
import { POST as onboardingPost } from "@/app/api/account/onboarding/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { db } from "@/lib/db";
import { signInWithGoogle } from "@/lib/domain/accounts";
import { accountSessionCookie } from "@/lib/http/session";
import { signupBody } from "../helpers/signup";

type Json = { error?: { code: string }; ok?: boolean; intent?: string };

async function signup(body: Record<string, unknown>) {
  const res = await signupPost(
    new Request("http://localhost:3000/api/auth/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    { params: Promise.resolve({}) },
  );
  return { status: res.status, body: (await res.json()) as Json };
}

async function onboard(body: unknown, account?: { id: string; sessionVersion: number }) {
  // The cookie header is "name=value; Path=...": a browser sends back only name=value.
  const cookie = account ? accountSessionCookie(account).split(";")[0] : undefined;
  const res = await onboardingPost(
    new Request("http://localhost:3000/api/account/onboarding", {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({}) },
  );
  return { status: res.status, body: (await res.json()) as Json };
}

const GOOGLE = { sub: "google-onboarding-1", email: "kemi@example.com", name: "Kemi Ade" };

describe("sign-up without a phone number", () => {
  it("opens the account; the phone stays empty until the person gives one", async () => {
    const body = signupBody({ email: "nophone@example.com" });
    delete body.phone;
    expect((await signup(body)).status).toBe(201);
    expect(await db().account.findUniqueOrThrow({ where: { email: "nophone@example.com" } })).toMatchObject({ phone: null, intent: "BUY" });
  });

  it("still refuses a phone number that is given but isn't a Nigerian mobile", async () => {
    expect((await signup(signupBody({ phone: "12345" }))).status).toBe(400);
  });
});

describe("the two taps after Continue with Google", () => {
  it("a new Google account starts with no intent, and the answer is saved on the account", async () => {
    const account = await signInWithGoogle(GOOGLE);
    expect(account.intent).toBeNull();
    const r = await onboard({ intent: "SELL", heardFrom: "INSTAGRAM" }, account);
    expect(r).toMatchObject({ status: 200, body: { ok: true, intent: "SELL" } });
    expect(await db().account.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ intent: "SELL", heardFrom: "INSTAGRAM" });
  });

  it("skipping the second question is fine, and a first answer to it is never overwritten", async () => {
    const account = await signInWithGoogle({ ...GOOGLE, sub: "google-onboarding-2", email: "tunde@example.com" });
    await onboard({ intent: "BUY" }, account);
    expect((await db().account.findUniqueOrThrow({ where: { id: account.id } })).heardFrom).toBeNull();
    await onboard({ intent: "BOTH", heardFrom: "FRIEND" }, account);
    await onboard({ intent: "BOTH", heardFrom: "EVENT" }, account);
    expect(await db().account.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ intent: "BOTH", heardFrom: "FRIEND" });
  });

  it("needs a signed-in person and a real choice", async () => {
    expect((await onboard({ intent: "BUY" })).status).toBe(401);
    const account = await signInWithGoogle({ ...GOOGLE, sub: "google-onboarding-3", email: "ngozi@example.com" });
    expect((await onboard({ intent: "NOBODY" }, account)).status).toBe(400);
    expect((await onboard({ intent: "BUY", heardFrom: "BILLBOARD" }, account)).status).toBe(400);
  });
});
