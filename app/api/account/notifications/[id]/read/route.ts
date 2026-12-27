import { db } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { Empty, route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/account/notifications/:id/read — marks one notification read. */
export const POST = route<undefined, { id: string }>({ name: "account.notifications.read-one", input: Empty }, async ({ params, req }) => {
  const account = await requireAccount(req);
  const existing = await db().notification.findUnique({ where: { id: params.id }, select: { accountId: true, readAt: true } });
  if (!existing || existing.accountId !== account.id) throw new DomainError("not_found", "Notification was not found.", 404);
  if (!existing.readAt) {
    await db().notification.updateMany({ where: { id: params.id, accountId: account.id, readAt: null }, data: { readAt: new Date() } });
  }
  return { body: { ok: true } };
});
