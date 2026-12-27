import { z } from "zod";
import { rotateDeviceSession } from "@/lib/auth/device-session";
import { route } from "@/lib/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  refreshToken: z.string().trim().min(20, "Send a valid refreshToken").max(256),
});

/**
 * POST /api/auth/token/refresh — rotates a mobile refresh token into a fresh access + refresh token pair.
 * Each refresh token works once.
 */
export const POST = route<z.output<typeof Body>>(
  {
    name: "auth.token.refresh",
    input: Body,
    limits: ({ ip }) => [{ key: `token-refresh:${ip}`, limit: 60, windowSeconds: 600 }],
  },
  async ({ input, ip }) => {
    const { tokens, account } = await rotateDeviceSession(input.refreshToken, ip);
    return {
      body: {
        ok: true,
        tokens,
        account: { id: account.id, email: account.email, name: account.name, isVendor: Boolean(account.vendorContactId) },
      },
    };
  },
);
