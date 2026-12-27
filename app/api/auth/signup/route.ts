import { z } from "zod";
import { attributionFrom, HEARD_DETAIL_MAX, HEARD_FROM, signupEventCookie } from "@/lib/attribution";
import { issueDeviceSession } from "@/lib/auth/device-session";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth/password";
import { assertAcceptablePassword } from "@/lib/auth/password-policy";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { normalizeEmail, signUp } from "@/lib/domain/accounts";
import { DomainError } from "@/lib/domain/errors";
import { normalizeNigerianPhone } from "@/lib/domain/vendor-profiles";
import { route } from "@/lib/http/route";
import { runAfterResponse } from "@/lib/http/after";
import { sendWelcomeNow } from "@/lib/notify/lifecycle";
import { accountSessionCookie } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A person on a web form needs a few seconds to fill this in; a script posting straight to the API doesn't. */
const MIN_FILL_MS = 3_000;
const MAX_FILL_MS = 24 * 60 * 60 * 1000;

const Body = z.object({
  firstName: z.string().trim().min(1, "Enter your first name").max(40),
  lastName: z.string().trim().min(1, "Enter your last name").max(40),
  email: z.string().trim().max(120).pipe(z.email("Enter a valid email")),
  /** Optional: a buyer doesn't need one to start, and sellers give theirs on the seller form. */
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`).max(PASSWORD_MAX),
  intent: z.enum(["BUY", "SELL", "BOTH"], { error: "Tell us how you'll use ProcureAI" }),
  organisation: z.string().trim().max(120).optional(),
  heardFrom: z.enum(HEARD_FROM).optional(),
  heardFromDetail: z.string().max(HEARD_DETAIL_MAX * 2).optional(),
  marketingOptIn: z.boolean().default(false),
  acceptTerms: z.literal(true, { error: "Tick the box to agree to the terms" }),
  /** Honeypot: real people never see this field, bots fill every field they find. */
  website: z.string().max(0).optional(),
  openedAt: z.number().int().optional(),
  turnstileToken: z.string().max(2048).optional(),
  client: z.enum(["web", "ios", "android"]).optional(),
  deviceName: z.string().trim().max(120).optional(),
});

function verifyMobileAppKey(req: Request): boolean {
  const configured = env().MOBILE_APP_KEY;
  if (!configured) return false;
  const given = req.headers.get("x-mobile-app-key")?.trim() ?? "";
  if (!given || !safeEqual(given, configured)) {
    throw new DomainError("invalid_mobile_key", "Update the ProcureAI app and try again.", 403);
  }
  return true;
}

/** POST /api/auth/signup — opens an account and signs in (cookie for web, Bearer + refresh tokens for native mobile). */
export const POST = route<z.output<typeof Body>>(
  { name: "auth.signup", input: Body, limits: ({ ip }) => [{ key: `signup:${ip}`, limit: 10, windowSeconds: 3600 }] },
  async ({ input, ip, req }) => {
    const mobile = input.client === "ios" || input.client === "android";
    const mobileAttested = mobile ? verifyMobileAppKey(req) : false;

    if (!mobile) {
      if (input.openedAt === undefined) {
        throw new DomainError("invalid_input", "Some fields are missing or invalid.", 400, { issues: [{ path: "openedAt", message: "Refresh the page and try again." }] });
      }
      const age = Date.now() - input.openedAt;
      if (age < MIN_FILL_MS || age > MAX_FILL_MS) {
        throw new DomainError("too_fast", "That was quick. Check your details and press the button again.", 400);
      }
    } else if (input.openedAt !== undefined) {
      const age = Date.now() - input.openedAt;
      if (age < MIN_FILL_MS || age > MAX_FILL_MS) {
        throw new DomainError("too_fast", "That was quick. Check your details and press the button again.", 400);
      }
    }

    let phone: string | null = null;
    if (input.phone) {
      try {
        phone = normalizeNigerianPhone(input.phone);
      } catch (err) {
        if (err instanceof DomainError) throw new DomainError(err.code, err.userMessage, 400, { issues: [{ path: "phone", message: err.userMessage }] });
        throw err;
      }
    }
    // Cloudflare's token works once. Everything that can refuse the form is checked first, so a refused password
    // or a taken email doesn't spend it and make the next try fail the bot check.
    const name = `${input.firstName} ${input.lastName}`;
    await assertAcceptablePassword(input.password, { email: normalizeEmail(input.email), name });
    if (await db().account.findUnique({ where: { email: normalizeEmail(input.email) }, select: { id: true } })) {
      throw new DomainError("email_taken", "There's already an account with this email. Sign in instead.", 409, { issues: [{ path: "email", message: "This email already has an account. Sign in instead." }] });
    }
    // Native apps attested with X-Mobile-App-Key don't embed a browser Turnstile iframe unless they also pass a token.
    if (!mobileAttested || input.turnstileToken) {
      await verifyTurnstile(input.turnstileToken, ip);
    }
    const account = await signUp({
      name,
      passwordChecked: true,
      email: input.email,
      password: input.password,
      ...(phone ? { phone } : {}),
      intent: input.intent,
      ...(input.organisation ? { organisation: input.organisation } : {}),
      ...(input.heardFrom ? { heardFrom: input.heardFrom, ...(input.heardFromDetail ? { heardFromDetail: input.heardFromDetail } : {}) } : {}),
      marketingOptIn: input.marketingOptIn,
      attribution: attributionFrom(req),
    });
    runAfterResponse("welcome-email", () => sendWelcomeNow(account.id));
    if (mobile && input.client) {
      const tokens = await issueDeviceSession(account, { platform: input.client, deviceName: input.deviceName, ip });
      return {
        status: 201,
        body: {
          ok: true,
          intent: input.intent,
          tokens,
          account: { id: account.id, email: account.email, name: account.name, isVendor: Boolean(account.vendorContactId) },
        },
      };
    }
    return { status: 201, body: { ok: true, intent: input.intent }, cookies: [accountSessionCookie(account), signupEventCookie("email", env().APP_BASE_URL.startsWith("https://"))] };
  },
);
