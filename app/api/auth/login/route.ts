import { z } from "zod";
import { issueDeviceSession } from "@/lib/auth/device-session";
import { completeLogin, logIn, normalizeEmail } from "@/lib/domain/accounts";
import { route } from "@/lib/http/route";
import { accountSessionCookie, clearLoginTicketCookie, loginTicketCookie, loginTicketToken } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  email: z.string().trim().max(120).pipe(z.email("Enter a valid email")),
  password: z.string().min(1, "Enter your password").max(200),
  client: z.enum(["web", "ios", "android"]).optional(),
  deviceName: z.string().trim().max(120).optional(),
});

/**
 * POST /api/auth/login — limited per address and per account, so guessing is slow from anywhere.
 * With two-step sign-in on, a correct password only earns a 5-minute ticket for /api/auth/login/verify.
 * Native mobile clients (`client: "ios" | "android"`) receive Bearer + refresh tokens instead of relying on cookies.
 */
export const POST = route<z.output<typeof Body>>(
  {
    name: "auth.login",
    input: Body,
    limits: ({ ip, input }) => [
      { key: `login-ip:${ip}`, limit: 30, windowSeconds: 600 },
      { key: `login-email:${normalizeEmail(input.email)}`, limit: 8, windowSeconds: 600 },
    ],
  },
  async ({ input, req, ip }) => {
    const account = await logIn(input);
    const mobile = input.client === "ios" || input.client === "android";
    if (account.totpEnabledAt) {
      const ticket = loginTicketToken(account.id);
      return {
        body: { twoFactor: true, ...(mobile ? { loginTicket: ticket } : {}) },
        cookies: [loginTicketCookie(account.id)],
      };
    }
    const signedIn = await completeLogin(account, { ip, userAgent: req.headers.get("user-agent") });
    if (mobile && input.client) {
      const tokens = await issueDeviceSession(signedIn, { platform: input.client, deviceName: input.deviceName, ip });
      return {
        body: {
          ok: true,
          tokens,
          account: { id: signedIn.id, email: signedIn.email, name: signedIn.name, isVendor: Boolean(signedIn.vendorContactId) },
        },
        cookies: [clearLoginTicketCookie()],
      };
    }
    return { body: { ok: true }, cookies: [accountSessionCookie(signedIn), clearLoginTicketCookie()] };
  },
);
