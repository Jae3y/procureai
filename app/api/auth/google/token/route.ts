import { z } from "zod";
import { attributionFrom } from "@/lib/attribution";
import { issueDeviceSession } from "@/lib/auth/device-session";
import { GoogleSignInError, googleTokenSignInEnabled, verifyGoogleIdToken } from "@/lib/auth/google";
import { completeLogin, googleSignIn } from "@/lib/domain/accounts";
import { DomainError } from "@/lib/domain/errors";
import { runAfterResponse } from "@/lib/http/after";
import { route } from "@/lib/http/route";
import { accountSessionCookie, clearLoginTicketCookie, loginTicketCookie, loginTicketToken } from "@/lib/http/session";
import { sendWelcomeNow } from "@/lib/notify/lifecycle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  idToken: z.string().trim().min(40, "Send a Google ID token").max(8192),
  nonce: z.string().trim().max(256).optional(),
  client: z.enum(["ios", "android", "web"]).default("ios"),
  deviceName: z.string().trim().max(120).optional(),
});

/**
 * POST /api/auth/google/token — verifies an RS256 Google ID token directly from native iOS/Android Google Sign-In SDKs
 * (against GOOGLE_CLIENT_ID and GOOGLE_MOBILE_CLIENT_IDS) and opens a rotatable DeviceSession without browser redirects.
 */
export const POST = route<z.output<typeof Body>>(
  {
    name: "auth.google.token",
    input: Body,
    limits: ({ ip }) => [{ key: `google-token:${ip}`, limit: 30, windowSeconds: 600 }],
  },
  async ({ input, req, ip }) => {
    if (!googleTokenSignInEnabled()) {
      throw new DomainError("google_off", "Google sign-in is not configured on this server.", 503);
    }
    let profile;
    try {
      profile = await verifyGoogleIdToken(input.idToken, input.nonce !== undefined ? { nonce: input.nonce } : {});
    } catch (err) {
      if (err instanceof GoogleSignInError) {
        throw new DomainError("google_failed", "Google sign-in could not be verified. Please try again.", 401);
      }
      throw err;
    }

    const { account, created } = await googleSignIn(profile, attributionFrom(req));
    if (created) {
      runAfterResponse("welcome-email", () => sendWelcomeNow(account.id));
    }

    if (account.totpEnabledAt) {
      const loginTicket = loginTicketToken(account.id);
      return {
        body: { twoFactor: true, created, loginTicket },
        cookies: input.client === "web" ? [loginTicketCookie(account.id)] : [],
      };
    }

    const signedIn = await completeLogin(account, { ip, userAgent: req.headers.get("user-agent") });
    const tokens = await issueDeviceSession(signedIn, { platform: input.client, deviceName: input.deviceName, ip });
    return {
      status: created ? 201 : 200,
      body: {
        ok: true,
        created,
        needsOnboarding: !signedIn.intent,
        tokens,
        account: { id: signedIn.id, email: signedIn.email, name: signedIn.name, isVendor: Boolean(signedIn.vendorContactId) },
      },
      cookies: input.client === "web" ? [accountSessionCookie(signedIn), clearLoginTicketCookie()] : [],
    };
  },
);
