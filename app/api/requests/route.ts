import { z } from "zod";
import { db } from "@/lib/db";
import { DEMO_BUYER } from "@/lib/demo/script";
import { verifySession } from "@/lib/crypto";
import { refundAiRequest, useAiRequest } from "@/lib/domain/ai-allowance";
import { DomainError } from "@/lib/domain/errors";
import { createRequest, IncompleteSpecError } from "@/lib/domain/requests";
import { env } from "@/lib/env";
import { formatNaira } from "@/lib/money";
import { route } from "@/lib/http/route";
import { accountFrom, BUYER_COOKIE, buyerIdsFrom, buyerSessionCookie, readCookie } from "@/lib/http/session";
import { civilDay, orderRef } from "@/lib/views/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ text: z.string().trim().min(5).max(500) });

const REQUEST_STATUSES = ["DRAFT", "COLLECTING", "VERIFYING", "RECOMMENDED", "APPROVED", "CANCELLED"] as const;

/** GET /api/requests — paginated list of the signed-in (or demo) buyer's purchase requests. */
export const GET = route({ name: "requests.list" }, async ({ req }) => {
  const buyerIds = await buyerIdsFrom(req);
  if (buyerIds.length === 0) throw new DomainError("sign_in_required", "Please sign in first.", 401);

  const url = new URL(req.url);
  const pageRaw = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "20", 10);
  const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(100, pageRaw)) : 1;
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, limitRaw)) : 20;
  const statusParam = url.searchParams.get("status")?.trim();
  const status = REQUEST_STATUSES.find((s) => s === statusParam);

  const where = {
    buyerId: { in: buyerIds },
    ...(status ? { status } : {}),
  };

  const [total, rows] = await Promise.all([
    db().request.count({ where }),
    db().request.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        order: { select: { id: true, number: true, amountKobo: true, status: true } },
        _count: { select: { quotes: true, vendors: true } },
      },
    }),
  ]);

  return {
    body: {
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      requests: rows.map((r) => ({
        id: r.id,
        item: r.item,
        quantity: r.quantity,
        budgetKobo: r.budgetKobo,
        budgetFormatted: formatNaira(r.budgetKobo),
        deadline: r.deadline.toISOString().slice(0, 10),
        status: r.status,
        isDemo: r.isDemo,
        vendorsInvited: r._count.vendors,
        quotesReceived: r._count.quotes,
        createdAt: r.createdAt.toISOString(),
        order: r.order
          ? {
              id: r.order.id,
              number: r.order.number,
              ref: orderRef(r.order.number),
              amountKobo: r.order.amountKobo,
              amountFormatted: formatNaira(r.order.amountKobo),
              status: r.order.status,
            }
          : null,
      })),
    },
  };
});

/** POST /api/requests — one sentence in, a parsed request out (or what's missing). */
export const POST = route({ name: "requests.create", input: Body, idempotent: true, limits: ({ subject }) => [{ key: `req:${subject}`, limit: 20, windowSeconds: 600 }] }, async ({ input, req }) => {
  const account = await accountFrom(req);
  const cookies: string[] = [];
  let buyerId = account?.buyerId ?? verifySession("buyer-session", readCookie(req, BUYER_COOKIE));
  if (!buyerId) {
    if (!env().DEMO_MODE) throw new DomainError("sign_in_required", "Sign in to start a purchase.", 401);
    // On a shared demo (an ADMIN_TOKEN is set) every visitor gets their own buyer, so one visitor
    // can't open another's orders; a local demo keeps the single presenter buyer.
    const shared = Boolean(env().ADMIN_TOKEN);
    const existing = shared ? null : await db().buyer.findFirst({ where: { email: DEMO_BUYER.email } });
    const buyer = existing ?? (await db().buyer.create({ data: { name: DEMO_BUYER.name, email: DEMO_BUYER.email } }));
    buyerId = buyer.id;
    cookies.push(buyerSessionCookie(buyer.id));
  }
  // A signed-in buyer's purchase uses one of today's AI requests; the demo is limited by IP above.
  if (account) await useAiRequest(account);
  try {
    const request = await createRequest({ rawText: input.text, buyerId, isDemo: !account });
    return { status: 201, body: { id: request.id }, cookies };
  } catch (err) {
    if (account) await refundAiRequest(account);
    if (err instanceof IncompleteSpecError) {
      const d = err.draft;
      return {
        status: 422,
        cookies,
        body: {
          error: { code: err.code, message: err.userMessage },
          draft: {
            item: d.item,
            quantity: d.quantity?.toLocaleString("en-NG") ?? null,
            budget: d.budgetKobo !== null ? formatNaira(d.budgetKobo) : null,
            deadline: d.deadline ? civilDay(d.deadline, new Date()) : null,
          },
        },
      };
    }
    throw err;
  }
});
