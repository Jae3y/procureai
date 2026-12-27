import { listDeviceSessions } from "@/lib/auth/device-session";
import { route } from "@/lib/http/route";
import { deviceSessionIdFrom, requireAccount } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/account/devices — lists active app and mobile device sessions for this account. */
export const GET = route({ name: "account.devices.list" }, async ({ req }) => {
  const account = await requireAccount(req);
  const devices = await listDeviceSessions(account, deviceSessionIdFrom(req));
  return { body: { devices } };
});
