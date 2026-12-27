import { revokeDeviceSession } from "@/lib/auth/device-session";
import { Empty, route } from "@/lib/http/route";
import { accountFrom, deviceSessionIdFrom, signOutCookies } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/auth/logout — clears browser cookies and revokes the active mobile device session when called with a Bearer token. */
export const POST = route({ name: "auth.logout", input: Empty }, async ({ req }) => {
  const sessionId = deviceSessionIdFrom(req);
  if (sessionId) {
    const account = await accountFrom(req);
    if (account) await revokeDeviceSession(account.id, sessionId);
  }
  return { body: { ok: true }, cookies: signOutCookies() };
});
