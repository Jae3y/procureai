import { z } from "zod";
import { attributionFrom, HEARD_DETAIL_MAX, HEARD_FROM, signupEventCookie } from "@/lib/attribution";
import { issueDeviceSession } from "@/lib/auth/device-session";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth/password";
import { assertAcceptablePassword } from "@/lib/auth/password-policy";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { normalizeEmail, signUp } from "@/lib/domain/accounts";
import { resolveVendorBank } from "@/lib/domain/bank-check";
import { DomainError } from "@/lib/domain/errors";
import { matchAccountOwner } from "@/lib/domain/matching";
import { MAX_STOREFRONTS_PER_ACCOUNT, registerVendor } from "@/lib/domain/vendor-profiles";
import { accountFrom, accountSessionCookie } from "@/lib/http/session";
import { route } from "@/lib/http/route";
import { runAfterResponse } from "@/lib/http/after";
import { sendWelcomeNow } from "@/lib/notify/lifecycle";
import { hasPayoutDetails, optionalAccountNumber, optionalBankCode, optionalRcNumber, ownerNameField, requirePayoutDetailsTogether } from "@/lib/http/seller-fields";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  businessName: z.string().trim().min(2, "Enter your business name").max(120),
  phone: z.string().trim().min(7, "Enter your phone number").max(20),
  sells: z.string().trim().min(3, "Say what you sell, e.g. T-shirts, printing").max(400),
  city: z.string().trim().min(2, "Enter your city").max(60),
  rcNumber: optionalRcNumber,
  ownerName: ownerNameField,
  /** Optional: a seller can register in a minute and add the payout account later (it is asked for again with the first quote). */
  bankCode: optionalBankCode,
  accountNumber: optionalAccountNumber,
  email: z.string().trim().max(120).pipe(z.email("Enter a business email")),
  consent: z.literal(true, { error: "Tick the box to agree to the terms and let ProcureAI check your business" }),
  /** Opens an account with the profile. Not needed when already signed in. */
  password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`).max(PASSWORD_MAX).optional(),
  /** Optional "how did you hear about us". Never blocks registering. */
  heardFrom: z.enum(HEARD_FROM).optional(),
  heardFromDetail: z.string().max(HEARD_DETAIL_MAX * 2).optional(),
  client: z.enum(["web", "ios", "android"]).optional(),
  deviceName: z.string().trim().max(120).optional(),
}).superRefine(requirePayoutDetailsTogether);

/** POST /api/vendors/register — a vendor joins the directory once, or a signed-in vendor adds another business arm. */
export const POST = route<z.output<typeof Body>>(
  { name: "vendors.register", input: Body, idempotent: true, limits: ({ subject }) => [{ key: `vreg-ip:${subject}`, limit: 10, windowSeconds: 3600 }] },
  async ({ input, req, ip }) => {
    const signedIn = await accountFrom(req);
    if (signedIn?.vendorContactId) {
      const count = await db().vendorContact.count({
        where: { OR: [{ ownerAccountId: signedIn.id }, { id: signedIn.vendorContactId }] },
      });
      if (count >= MAX_STOREFRONTS_PER_ACCOUNT) {
        throw new DomainError("too_many_storefronts", `You can manage up to ${MAX_STOREFRONTS_PER_ACCOUNT} businesses under one account.`, 409);
      }
    }
    if (!signedIn && input.password) {
      const taken = await db().account.findUnique({ where: { email: normalizeEmail(input.email) }, select: { id: true } });
      if (taken) throw new DomainError("email_taken", "There's already an account with this email. Sign in, then register your business.", 409);
    }

    // Only when the seller gave payout details now; otherwise they are asked for with the first quote.
    const bankCheck = hasPayoutDetails(input) ? await resolveVendorBank(input.bankCode ?? "", input.accountNumber ?? "") : null;
    if (bankCheck?.status === "invalid") {
      throw new DomainError("invalid_bank_account", bankCheck.message, 400, {
        issues: [{ path: "accountNumber", message: bankCheck.message }],
      });
    }
    if (bankCheck?.status === "verified" && !input.rcNumber?.trim()) {
      const nameMatch = matchAccountOwner(bankCheck.accountName, input.ownerName, input.businessName);
      if (nameMatch.verdict === "FAILED") {
        throw new DomainError(
          "account_name_mismatch",
          `That account belongs to ${bankCheck.accountName}. Enter the full name on the account, or use an account in your own name.`,
          400,
          { issues: [{ path: "ownerName", message: `Account belongs to ${bankCheck.accountName}` }] },
        );
      }
    }

    const { password, client, deviceName, ...profile } = input;
    // Checked before the profile is saved: a refused password used to leave the business registered with no
    // account, so trying again with a better password answered "this phone number is already registered".
    if (!signedIn && password) await assertAcceptablePassword(password, { email: normalizeEmail(input.email), name: input.businessName });
    const attribution = attributionFrom(req);
    const created = await registerVendor(
      { ...profile, ...(signedIn ? { ownerAccountId: signedIn.id } : {}) },
      attribution,
    );
    const account = signedIn ?? (password ? await signUp({ name: created.businessName, email: input.email, password, signupMethod: "vendor", attribution }) : null);
    if (!account) return { status: 201, body: created };
    await Promise.all([
      db().account.update({
        where: { id: account.id },
        data: { vendorContactId: created.id, intent: account.intent === "BUY" ? "BOTH" : (account.intent ?? "SELL") },
      }),
      db().vendorContact.updateMany({ where: { id: created.id, ownerAccountId: null }, data: { ownerAccountId: account.id } }),
    ]);
    // A new account gets the vendor welcome now that it's linked to the business (a signed-in buyer already had theirs).
    if (!signedIn) runAfterResponse("welcome-email", () => sendWelcomeNow(account.id));
    if (!signedIn && (client === "ios" || client === "android")) {
      const tokens = await issueDeviceSession(account, { platform: client, deviceName, ip });
      return { status: 201, body: { ...created, tokens } };
    }
    return { status: 201, body: created, cookies: signedIn ? [] : [accountSessionCookie(account), signupEventCookie("email", env().APP_BASE_URL.startsWith("https://"))] };
  },
);
