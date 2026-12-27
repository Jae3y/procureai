import { revokeDeviceSession } from "@/lib/auth/device-session";
import { DomainError } from "@/lib/domain/errors";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** DELETE /api/account/devices/:id — revokes a specific mobile or app device session. */
export const DELETE = route<undefined, { id: string }>({ name: "account.devices.revoke" }, async ({ params, req }) => {
  const account = await requireAccount(req);
  const revoked = await revokeDeviceSession(account.id, params.id);
  if (!revoked) throw new DomainError("not_found", "Device session was not found.", 404);
  return { body: { ok: true } };
});
