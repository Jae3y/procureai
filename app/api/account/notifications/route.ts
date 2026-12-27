import { db } from "@/lib/db";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";
import { lagosDay, lagosTime } from "@/lib/views/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/account/notifications — cursor-paginated notifications and unread count for mobile & web clients. */
export const GET = route({ name: "account.notifications.list" }, async ({ req }) => {
  const account = await requireAccount(req);
  const url = new URL(req.url);
  const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "20", 10);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, limitRaw)) : 20;
  const cursor = url.searchParams.get("cursor")?.trim() || undefined;
  const unreadOnly = url.searchParams.get("unreadOnly") === "true";

  const where = {
    accountId: account.id,
    ...(unreadOnly ? { readAt: null } : {}),
  };

  const [unreadCount, rows] = await Promise.all([
    db().notification.count({ where: { accountId: account.id, readAt: null } }),
    db().notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
  ]);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

  return {
    body: {
      unreadCount,
      nextCursor,
      notifications: page.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        href: n.href,
        unread: !n.readAt,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        createdAt: n.createdAt.toISOString(),
        when: `${lagosDay(n.createdAt)} ${lagosTime(n.createdAt)}`,
      })),
    },
  };
});
