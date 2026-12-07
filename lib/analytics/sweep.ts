import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getSetting, setSetting } from "@/lib/domain/settings";
import { attributionProps, buildPayload, heardFromProps, isBuyerAccount, paymentEventName, type CapturePayload } from "./events";
import { analyticsServerEnabled, captureBatch } from "./server";

/**
 * The business events (sign-ups, requests, quotes, orders, payments) are read from the database and sent to PostHog
 * by the background tick, not fired from the request code. Two reasons: payment and order code stays exactly as it
 * is, and a PostHog outage can never slow or break a sign-up or a payment.
 *
 * Each pass reads rows newer than a watermark (kept in DemoSetting), re-reading a short overlap so a row that
 * committed late is not missed. Every event has a deterministic uuid, so a row sent twice is stored once by PostHog.
 * A failed send leaves the watermark where it was, so the next pass retries.
 */

const OVERLAP_MS = 10 * 60 * 1000;
const SETTLE_MS = 15 * 1000;
const PAGE = 500;

export type SweepResult = { sent: number; skipped: "off" | "first-run" | "empty" | null };

type Row<T> = { at: Date; payload: T };

export async function sweepAnalytics(now: Date = new Date(), fetchImpl: typeof fetch = fetch): Promise<SweepResult> {
  if (!analyticsServerEnabled()) return { sent: 0, skipped: "off" };
  const stored = await getSetting("analyticsWatermark");
  const upTo = new Date(now.getTime() - SETTLE_MS);
  if (!stored || Number.isNaN(Date.parse(stored))) {
    // First pass: start from now. Nothing from before the switch-on is back-filled.
    await setSetting("analyticsWatermark", upTo.toISOString());
    return { sent: 0, skipped: "first-run" };
  }
  const watermark = new Date(stored);
  const since = new Date(watermark.getTime() - OVERLAP_MS);
  const window = { gte: since, lt: upTo };

  const rows: Array<Row<CapturePayload>> = [];
  let cappedAt: Date | null = null;
  const note = (found: number, last: Date | undefined) => {
    if (found >= PAGE && last && (!cappedAt || last < cappedAt)) cappedAt = last;
  };

  const paymentsMode = env().koraMode === "test" || env().DEMO_MODE ? "test" : "live";
  const d = db();

  // Buyer accounts. (Vendor-form accounts count once, below, as a vendor sign-up.)
  const accounts = await d.account.findMany({
    where: { createdAt: window },
    orderBy: { createdAt: "asc" },
    take: PAGE,
    select: { id: true, createdAt: true, signupMethod: true, vendorContactId: true, googleSub: true, intent: true, utmSource: true, utmMedium: true, utmCampaign: true, utmContent: true, ref: true, heardFrom: true },
  });
  note(accounts.length, accounts.at(-1)?.createdAt);
  for (const a of accounts) {
    if (!isBuyerAccount(a)) continue;
    const method = a.signupMethod === "google" || (a.signupMethod === null && a.googleSub !== null) ? "google" : "email";
    rows.push({ at: a.createdAt, payload: buildPayload("buyer_signup_completed", a.id, a.id, a.createdAt, { ...attributionProps(a), ...heardFromProps(a.heardFrom), method }) });
  }

  const vendors = await d.vendorContact.findMany({
    where: { registeredAt: window, isDemo: false },
    orderBy: { registeredAt: "asc" },
    take: PAGE,
    select: { id: true, registeredAt: true, utmSource: true, utmMedium: true, utmCampaign: true, utmContent: true, ref: true, heardFrom: true, account: { select: { id: true } } },
  });
  note(vendors.length, vendors.at(-1)?.registeredAt ?? undefined);
  for (const v of vendors) {
    if (!v.registeredAt) continue;
    rows.push({ at: v.registeredAt, payload: buildPayload("vendor_signup_completed", v.account?.id ?? `vendor_${v.id}`, v.id, v.registeredAt, { ...attributionProps(v), ...heardFromProps(v.heardFrom) }) });
  }

  // Requests by buyers with an account. The first real one is also the buyer's activation (see ACTIVATION_DEFINITION).
  const requests = await d.request.findMany({
    where: { createdAt: window, isDemo: false, buyer: { account: { isNot: null } } },
    orderBy: { createdAt: "asc" },
    take: PAGE,
    select: { id: true, createdAt: true, buyerId: true, buyer: { select: { account: { select: { id: true, signupMethod: true, vendorContactId: true, googleSub: true, intent: true, utmSource: true, utmMedium: true, utmCampaign: true, utmContent: true, ref: true } } } } },
  });
  note(requests.length, requests.at(-1)?.createdAt);
  for (const r of requests) {
    const account = r.buyer.account;
    if (!account) continue;
    rows.push({ at: r.createdAt, payload: buildPayload("request_created", account.id, r.id, r.createdAt, { request_id: r.id }) });
    if (!isBuyerAccount(account)) continue;
    const first = await d.request.findFirst({ where: { buyerId: r.buyerId, isDemo: false }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
    if (first?.id === r.id) rows.push({ at: r.createdAt, payload: buildPayload("activated", account.id, account.id, r.createdAt, { ...attributionProps(account), request_id: r.id }) });
  }

  // Quotes that reached a buyer's request.
  const quotes = await d.quote.findMany({
    where: { receivedAt: window, request: { isDemo: false, buyer: { account: { isNot: null } } } },
    orderBy: { receivedAt: "asc" },
    take: PAGE,
    select: { id: true, receivedAt: true, requestId: true, request: { select: { buyer: { select: { account: { select: { id: true } } } } } } },
  });
  note(quotes.length, quotes.at(-1)?.receivedAt);
  for (const q of quotes) {
    const buyerAccountId = q.request.buyer.account?.id;
    if (buyerAccountId) rows.push({ at: q.receivedAt, payload: buildPayload("quote_received", buyerAccountId, q.id, q.receivedAt, { quote_id: q.id, request_id: q.requestId }) });
  }

  // Orders started (a quote approved).
  const orders = await d.order.findMany({
    where: { createdAt: window, request: { isDemo: false, buyer: { account: { isNot: null } } } },
    orderBy: { createdAt: "asc" },
    take: PAGE,
    select: { id: true, createdAt: true, requestId: true, request: { select: { buyer: { select: { account: { select: { id: true } } } } } } },
  });
  note(orders.length, orders.at(-1)?.createdAt);
  for (const o of orders) {
    const buyerAccountId = o.request.buyer.account?.id;
    if (buyerAccountId) rows.push({ at: o.createdAt, payload: buildPayload("order_started", buyerAccountId, o.id, o.createdAt, { order_id: o.id, request_id: o.requestId }) });
  }

  // Payments: an order's first move to HELD means the buyer's money arrived (the growth-stats "purchase").
  const held = await d.orderTransition.findMany({
    where: { toState: "HELD", at: window, order: { request: { isDemo: false, buyer: { account: { isNot: null } } } } },
    orderBy: { at: "asc" },
    take: PAGE,
    select: { orderId: true, at: true, order: { select: { amountKobo: true, request: { select: { buyer: { select: { account: { select: { id: true } } } } } } } } },
  });
  note(held.length, held.at(-1)?.at);
  const seen = new Set<string>();
  for (const t of held) {
    const buyerAccountId = t.order.request.buyer.account?.id;
    if (!buyerAccountId || seen.has(t.orderId)) continue;
    seen.add(t.orderId);
    const firstHeld = await d.orderTransition.findFirst({ where: { orderId: t.orderId, toState: "HELD" }, orderBy: { seq: "asc" }, select: { at: true } });
    if (firstHeld && firstHeld.at.getTime() !== t.at.getTime()) continue; // a later HELD (re-entry); the first one was already reported
    const name = paymentEventName(paymentsMode);
    rows.push({ at: t.at, payload: buildPayload(name, buyerAccountId, t.orderId, t.at, { order_id: t.orderId, amount_minor: Number.parseInt(t.order.amountKobo.toString(), 10), currency: "NGN", payments_mode: paymentsMode }) });
  }

  const nextWatermark = cappedAt ?? upTo;
  const due = rows.filter((r) => r.at < nextWatermark || cappedAt === null).sort((a, b) => a.at.getTime() - b.at.getTime());
  if (due.length > 0) {
    for (let i = 0; i < due.length; i += 100) {
      const ok = await captureBatch(due.slice(i, i + 100).map((r) => r.payload), fetchImpl);
      if (!ok) return { sent: i, skipped: null }; // watermark stays; the next pass retries (same uuids, so no double counting)
    }
  }
  await setSetting("analyticsWatermark", nextWatermark.toISOString());
  return { sent: due.length, skipped: due.length === 0 ? "empty" : null };
}
