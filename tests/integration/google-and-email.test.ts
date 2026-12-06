import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as approvePost } from "@/app/api/requests/[id]/approve/route";
import { db } from "@/lib/db";
import { changePassword, logIn, requestDeletion, requireCurrentPassword, signInWithGoogle, signUp } from "@/lib/domain/accounts";
import { createRequest } from "@/lib/domain/requests";
import { resetEnvCache } from "@/lib/env";
import { accountForCookie, accountSessionCookie } from "@/lib/http/session";
import { renderEmail } from "@/lib/notify/email-template";
import { useKoraDouble } from "../helpers/kora";

useKoraDouble();

function setEnv(vars: Record<string, string>) {
  Object.assign(process.env, vars);
  resetEnvCache();
}

afterEach(() => {
  setEnv({ RESEND_API_KEY: "", OPS_ALERT_EMAIL: "" });
  vi.unstubAllGlobals();
});

const GOOGLE = { sub: "google-sub-1", email: "ada@example.com", name: "Ada Obi" };

describe("Continue with Google", () => {
  it("a new person gets an account with a confirmed email and no password", async () => {
    const a = await signInWithGoogle(GOOGLE);
    expect(a).toMatchObject({ email: "ada@example.com", googleSub: "google-sub-1", passwordHash: null });
    expect(a.emailVerifiedAt).not.toBeNull();
    expect((await signInWithGoogle(GOOGLE)).id).toBe(a.id); // same Google account, same ProcureAI account
  });

  it("links to an existing account with the same email, which Google has proven", async () => {
    const existing = await signUp({ name: "Ada Obi", email: "ada@example.com", password: "a long unusual passphrase" });
    const viaGoogle = await signInWithGoogle(GOOGLE);
    expect(viaGoogle.id).toBe(existing.id);
    expect(viaGoogle.googleSub).toBe("google-sub-1");
  });

  it("an account nobody confirmed loses its password and sessions when Google proves who owns the email", async () => {
    // Someone opens an account with another person's email and waits for them to arrive through Google.
    const squatter = await signUp({ name: "Not Ada", email: "ada@example.com", password: "a long unusual passphrase" });
    const staleCookie = accountSessionCookie(squatter).split(";")[0]?.split("=")[1] ?? "";
    const owner = await signInWithGoogle(GOOGLE);
    expect(owner.id).toBe(squatter.id);
    expect(owner.passwordHash).toBeNull();
    expect(owner.emailVerifiedAt).not.toBeNull();
    await expect(logIn({ email: "ada@example.com", password: "a long unusual passphrase" })).rejects.toMatchObject({ code: "bad_login" });
    expect(await accountForCookie(decodeURIComponent(staleCookie))).toBeNull();
  });

  it("a confirmed account keeps its password when Google is linked", async () => {
    const existing = await signUp({ name: "Ada Obi", email: "ada@example.com", password: "a long unusual passphrase" });
    await db().account.update({ where: { id: existing.id }, data: { emailVerifiedAt: new Date() } });
    const linked = await signInWithGoogle(GOOGLE);
    expect(linked.passwordHash).toMatch(/^scrypt\$/);
    expect(linked.sessionVersion).toBe(existing.sessionVersion);
  });

  it("refuses a second, different Google account for an email that's already linked", async () => {
    await signInWithGoogle(GOOGLE);
    await expect(signInWithGoogle({ ...GOOGLE, sub: "google-sub-2" })).rejects.toMatchObject({ code: "google_mismatch" });
  });

  it("links a registered vendor profile with the same email", async () => {
    const contact = await db().vendorContact.create({
      data: { businessName: "Owerri Prints", phone: "+234 803 555 0111", category: "printing", city: "Owerri", registeredAt: new Date(), rcNumber: "RC00000011", bankCode: "058", accountNumber: "0123456789", email: "ada@example.com" },
    });
    expect((await signInWithGoogle(GOOGLE)).vendorContactId).toBe(contact.id);
  });

  it("a Google-only account sets a first password only right after signing in", async () => {
    const a = await signInWithGoogle(GOOGLE);
    await expect(requireCurrentPassword(a, "anything")).rejects.toMatchObject({ code: "no_password" });
    const stale = await db().account.update({ where: { id: a.id }, data: { lastLoginAt: new Date(Date.now() - 60 * 60 * 1000) } });
    await expect(changePassword(stale, "", "a fresh long passphrase")).rejects.toMatchObject({ code: "sign_in_again" });
    const fresh = await db().account.update({ where: { id: a.id }, data: { lastLoginAt: new Date() } });
    const updated = await changePassword(fresh, "", "a fresh long passphrase");
    expect(updated.passwordHash).toMatch(/^scrypt\$/);
  });
});

describe("email", () => {
  it("renders branded HTML with everything escaped, and a plain-text twin", () => {
    const { html, text } = renderEmail({ heading: "Hi <script>", paragraphs: ["A & B"], button: { label: "Open", url: "https://procureai.com.ng/x?a=1&b=2" } });
    expect(html).toContain("Hi &lt;script&gt;");
    expect(html).toContain("A &amp; B");
    expect(html).not.toContain("<script>");
    expect(text).toContain("Open: https://procureai.com.ng/x?a=1&b=2");
    expect(text).toContain("PROCURE-AI TECHNOLOGIES (BN 9976366)");
  });

  it("loads Fraunces + Inter with deliberate fallbacks, and no bare Arial/Helvetica stacks", () => {
    const { html } = renderEmail({ heading: "Welcome", paragraphs: ["Hello"], button: { label: "Open", url: "https://procureai.com.ng/x" } });
    expect(html).toContain("fonts.googleapis.com/css2?family=Fraunces");
    expect(html).toContain("family=Inter");
    expect(html).toMatch(/<h1[^>]*font:700 26px\/1\.2 'Fraunces',Georgia,'Times New Roman',serif/);
    expect(html).toMatch(/<p[^>]*font:400 16px\/1\.55 'Inter','Helvetica Neue',Helvetica,Arial,sans-serif/);
    expect(html).not.toMatch(/font:[^;"]*\bArial,Helvetica,sans-serif/);
  });

  it("shows the ProcureAI logo in the header: an <img> with an absolute HTTPS procureai.com.ng URL, alt text and the name as live text", () => {
    const { html } = renderEmail({ heading: "Welcome", paragraphs: ["Hello"] });
    expect(html).toMatch(/<img src="https:\/\/procureai\.com\.ng\/email\/logo\.png" width="40" height="40" alt="ProcureAI logo"/);
    expect(html).toContain(">ProcureAI</td>");
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(existsSync(join(process.cwd(), "public/email/logo.png"))).toBe(true);
  });

  it("once email works, a real purchase can't be paid for until the email is confirmed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    setEnv({ RESEND_API_KEY: "re_test_only_not_a_real_key" });
    const account = await signUp({ name: "Kemi Ade", email: "kemi@example.com", password: "a long unusual passphrase" });
    const request = await createRequest({ rawText: "300 branded T-shirts, under ₦1.5m, delivered by 23 December", buyerId: account.buyerId, isDemo: false });
    const cookie = accountSessionCookie(account).split(";")[0] ?? "";
    const res = await approvePost(
      new Request(`http://localhost:3000/api/requests/${request.id}/approve`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: "{}" }),
      { params: Promise.resolve({ id: request.id }) },
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("email_unconfirmed");
  });

  it("the owner is alerted when someone asks to delete their account", async () => {
    const owner = await signUp({ name: "Jackson Owner", email: "owner@example.com", password: "a long unusual passphrase" });
    setEnv({ OPS_ALERT_EMAIL: "Owner@Example.com" });
    const someone = await signUp({ name: "Tunde Bello", email: "tunde@example.com", password: "a long unusual passphrase" });
    await requestDeletion(someone);
    const alert = await db().notification.findFirstOrThrow({ where: { accountId: owner.id, kind: "ops.deletion" } });
    expect(alert.body).toContain("tunde@example.com");
    // Asking again doesn't alert the owner again.
    await requestDeletion(someone);
    expect(await db().notification.count({ where: { accountId: owner.id, kind: "ops.deletion" } })).toBe(1);
  });
});
