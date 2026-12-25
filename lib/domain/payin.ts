import { randomBytes } from "node:crypto";
import { db, transaction, type Tx } from "@/lib/db";
import { buyerPaysKobo } from "./fees";
import { env } from "@/lib/env";
import type { Order, PayIn, PayInStatus } from "@/lib/generated/prisma/client";
import { isProviderError, payments, providerFor, type ChargeSnapshot } from "@/lib/payments";
import { log } from "@/lib/log";
import { formatNaira, type Kobo } from "@/lib/money";
import { DomainError, NotFoundError, UnknownReferenceError } from "./errors";
import { issueHandoverCode } from "./handover";
import { notifyBuyerHandoverCode } from "@/lib/notify/notifications";
import { recordApiEvent, toJson } from "./kora-events";
import { dispatchStage } from "./payouts";
import { type Cause, lockOrder, transition } from "./state";
import { orderEvent } from "./timeline";

/**
 * PAY-IN — one-time Kora bank-transfer accounts, and the truthful-amounts rule:
 *
 *   For bank transfers the webhook carries the amount we REQUESTED, not what was paid
 *   (docs: handling-underpayments-and-overpayments.md). So every charge event — webhook, poller,
 *   or a buyer pressing "I've sent it" — re-queries GET /charges/:reference and credits the order
 *   from Kora's `amount_accepted` (falling back to `amount_paid` only if Kora omits it).
 *
 * Applying a query result is idempotent and monotonic: a PayIn leaves PROCESSING exactly once, so
 * the webhook, the poller and a manual re-check can race and still produce one credit and one
 * state change.
 */

export type { ChargeSnapshot };

export type FollowUp =
  | { kind: "DISPATCH_STAGE_1" }
  | { kind: "TOP_UP"; shortfallKobo: Kobo }
  | { kind: "NEXT_INSTALMENT"; remainingKobo: Kobo }
  | { kind: "NEW_ACCOUNT" }
  | null;

/**
 * initial      — the order's first account
 * instalment   — the next account of a planned split (Kora caps one account at ₦1,000,000)
 * top-up       — the rest after a genuine underpayment
 * replacement  — a fresh account after an earlier one expired or its creation outcome was unknown
 */
export type PayInKind = "initial" | "instalment" | "top-up" | "replacement";
export type ApplyResult = { changed: boolean; followUp: FollowUp; orderId: string };

function payInReference(orderId: string, sequence: number, kind: PayInKind): string {
  if (sequence === 1) return `PA-${orderId}`;
  return `PA-${orderId}-${kind === "top-up" ? "T" : kind === "instalment" ? "P" : "R"}${sequence}`;
}

async function nextSequence(orderId: string): Promise<number> {
  const last = await db().payIn.findFirst({ where: { orderId }, orderBy: { sequence: "desc" }, select: { sequence: true } });
  return (last?.sequence ?? 0) + 1;
}

/**
 * Creates a Kora one-time account for `amountKobo` and records it. Kora is called first (outside
 * any lock), then the PayIn and the order transition are written together. If Kora reports the
 * reference already exists (an earlier attempt landed but we never heard back), a fresh reference
 * is used: the orphaned account was never shown to anyone and expires unpaid.
 */
export async function openPayIn(
  orderId: string,
  amountKobo: Kobo,
  kind: PayInKind,
  cause: Cause,
): Promise<PayIn> {
  const order = await db().order.findUnique({
    where: { id: orderId },
    include: { request: { include: { buyer: true } }, vendor: true },
  });
  if (!order) throw new NotFoundError("Order");
  const e = env();
  const provider = payments();
  // A provider may cap one transfer account (Kora: ₦1,000,000, real sandbox 422 "amount must be less
  // than or equal to 1000000"). Larger orders are paid across several accounts, each credited from
  // the provider's own answer — never by pretending one account took more than it allows.
  const cap = provider.limits.maxChargeKobo;
  const requestKobo = !e.ENABLE_CHECKOUT_REDIRECT && amountKobo > cap ? cap : amountKobo;

  let sequence = await nextSequence(orderId);
  for (let attempt = 0; attempt < 3; attempt++, sequence++) {
    // The third try gets a one-off suffix. Kora also uses up a reference when it refuses a charge, and those never reach
    // our table, so counting alone would pick the same used reference on every later retry and leave the order stuck.
    const reference = payInReference(orderId, sequence, kind) + (attempt > 1 ? `-${randomBytes(3).toString("hex")}` : "");
    try {
      const metadata = { orderId, orderNumber: String(order.number), kind };
      const accountName = `ProcureAI / PA-${String(order.number).padStart(4, "0")}`;
      const customer = { name: order.request.buyer.name, email: order.request.buyer.email };
      const narration = `ProcureAI PA-${String(order.number).padStart(4, "0")} · ${order.request.item}`;

      // Each channel normalises its own answer, so everything below is channel-agnostic.
      const opened = e.ENABLE_CHECKOUT_REDIRECT
        ? await provider
            .openCheckout({ reference, amountKobo: requestKobo, customer, narration, redirectUrl: `${e.APP_BASE_URL}/orders/${orderId}/pay`, metadata })
            .then((r) => ({
              raw: r.raw,
              channel: "checkout",
              expectedKobo: requestKobo,
              feeKobo: null,
              accountNumber: null,
              accountName: null,
              bankName: null,
              expiresAt: null,
              checkoutUrl: r.data.checkoutUrl,
            }))
        : await provider
            .openTransferAccount({ reference, amountKobo: requestKobo, customer, accountName, narration, metadata })
            .then((r) => ({ raw: r.raw, channel: "bank_transfer", ...r.data, checkoutUrl: null }));

      return await transaction(async (tx) => {
        let locked = await lockOrder(tx, orderId);
        const isTransfer = opened.channel === "bank_transfer";
        const payIn = await tx.payIn.create({
          data: {
            orderId,
            sequence,
            reference,
            provider: provider.id,
            channel: opened.channel,
            amountRequestedKobo: requestKobo,
            amountExpectedKobo: opened.expectedKobo,
            feeKobo: opened.feeKobo,
            accountNumber: opened.accountNumber,
            accountName: opened.accountName,
            bankName: opened.bankName,
            expiresAt: opened.expiresAt,
            checkoutUrl: opened.checkoutUrl,
            koraResponse: toJson(opened.raw),
          },
        });
        await tx.order.update({
          where: { id: orderId },
          data: {
            chargeReference: reference,
            virtualAccount: toJson({
              accountNumber: payIn.accountNumber,
              accountName: payIn.accountName,
              bankName: payIn.bankName,
              expiresAt: payIn.expiresAt?.toISOString() ?? null,
              checkoutUrl: payIn.checkoutUrl,
              reference,
            }),
          },
        });
        // An UNDERPAID order stays UNDERPAID while the account for the rest is open (the shortfall
        // is what the buyer must see); only a fresh order moves to AWAITING_PAYMENT.
        if (locked.status === "CREATED") {
          locked = await transition(tx, locked, "AWAITING_PAYMENT", { ...cause, note: `account ${reference}` });
        }
        await orderEvent(tx, orderId, {
          kind: "info",
          title: kind === "top-up" ? "Account for the rest is ready" : kind === "instalment" ? "Account for the next transfer is ready" : "One-time account ready",
          detail: isTransfer
            ? `${bankLabel(payIn.bankName)} · ${spaced(payIn.accountNumber ?? "")} · ${formatNaira(payIn.amountExpectedKobo)}`
            : `Checkout · ${formatNaira(amountKobo)}`,
          amountKobo: payIn.amountExpectedKobo,
          koraReference: reference,
          signature: "API",
        });
        return payIn;
      });
    } catch (err) {
      if (isProviderError(err) && err.kind === "duplicate_reference" && attempt < 2) {
        log.warn({ orderId, reference, provider: provider.id }, "charge reference already exists at the provider; opening a replacement account");
        continue;
      }
      throw err;
    }
  }
  throw new DomainError("payin_unavailable", "We couldn't open a payment account for this order. Try again.", 502);
}

function payInStatusFor(koraStatus: string): PayInStatus | null {
  if (koraStatus === "success") return "SUCCESS";
  if (koraStatus === "failed") return "FAILED";
  if (koraStatus === "expired") return "EXPIRED";
  return null;
}

/**
 * Applies one Kora answer about a charge. Runs under the order lock; safe to call any number of
 * times with any mix of stale and fresh answers.
 */
export async function applyChargeSnapshot(reference: string, snap: ChargeSnapshot, raw: unknown, cause: Cause): Promise<ApplyResult> {
  return transaction(async (tx) => {
    const found = await tx.payIn.findUnique({ where: { reference }, select: { orderId: true } });
    if (!found) throw new UnknownReferenceError(reference);
    let order = await lockOrder(tx, found.orderId);
    const payIn = await tx.payIn.findUniqueOrThrow({ where: { reference } });

    await recordApiEvent(tx, {
      type: "charge.query",
      reference,
      orderId: order.id,
      raw,
      fingerprint: { reference, status: snap.status, paid: snap.paidKobo?.toString(), accepted: snap.acceptedKobo?.toString(), event: snap.paymentEvent },
    });
    await tx.payIn.update({ where: { id: payIn.id }, data: { lastQueriedAt: new Date(), lastQueryResponse: toJson(raw) } });

    if (payIn.status !== "PROCESSING") return { changed: false, followUp: null, orderId: order.id };

    const signature = cause.type === "WEBHOOK" ? "VERIFIED" : "API";
    const final = payInStatusFor(snap.status);

    if (final === "SUCCESS") {
      const paid = snap.paidKobo ?? snap.acceptedKobo ?? snap.amountKobo;
      const accepted = snap.acceptedKobo ?? paid;
      await tx.payIn.update({
        where: { id: payIn.id },
        data: { status: "SUCCESS", amountPaidKobo: paid, amountAcceptedKobo: accepted, feeKobo: snap.feeKobo, creditedAt: new Date() },
      });
      if (accepted > 0n) {
        await tx.ledgerEntry.createMany({
          data: [
            { orderId: order.id, account: "BUYER_PAYIN", direction: "DEBIT", amountKobo: accepted, koraReference: reference, sourceType: "PAYIN", sourceId: payIn.id },
            { orderId: order.id, account: "HELD", direction: "CREDIT", amountKobo: accepted, koraReference: reference, sourceType: "PAYIN", sourceId: payIn.id },
          ],
        });
      }
      order = await tx.order.update({
        where: { id: order.id },
        data: { amountPaidKobo: order.amountPaidKobo + paid, amountAcceptedKobo: order.amountAcceptedKobo + accepted },
      });
      await orderEvent(tx, order.id, {
        kind: "kora",
        title: "charge.success",
        detail: payIn.accountNumber ? `Paid into ${spaced(payIn.accountNumber)}` : "Paid by checkout",
        amountKobo: accepted,
        koraReference: reference,
        signature,
      });
      if (snap.paymentEvent === "overpayment" || accepted > payIn.amountExpectedKobo) {
        await orderEvent(tx, order.id, {
          kind: "info",
          title: "Overpaid",
          detail: snap.message ?? `${formatNaira(accepted)} accepted against ${formatNaira(payIn.amountExpectedKobo)} expected.`,
          koraReference: reference,
        });
      }
      return afterCredit(tx, order, cause, accepted >= payIn.amountExpectedKobo);
    }

    if (final === "FAILED" || final === "EXPIRED") {
      await tx.payIn.update({ where: { id: payIn.id }, data: { status: final } });
      await orderEvent(tx, order.id, {
        kind: "kora",
        title: final === "FAILED" ? "charge.failed" : "charge.expired",
        detail: final === "EXPIRED" ? "The one-time account closed before payment arrived" : snap.message ?? "The payment failed",
        koraReference: reference,
        signature,
      });
      return { changed: true, followUp: { kind: "NEW_ACCOUNT" }, orderId: order.id };
    }

    // Still processing. With Kora's default "Return all" preference an underpayment is reversed to
    // the payer and the charge stays processing — nothing is held, so say so once.
    // Polled every few seconds, so each reversed amount is reported once, not once per poll.
    const reported = (title: string, amountKobo: Kobo) =>
      tx.orderEvent.count({ where: { orderId: order.id, koraReference: reference, title, amountKobo } }).then((n) => n > 0);
    if (snap.paidKobo !== null && snap.paidKobo > 0n && snap.paidKobo < payIn.amountExpectedKobo && !(await reported("charge.underpaid", snap.paidKobo))) {
      await orderEvent(tx, order.id, {
        kind: "kora",
        title: "charge.underpaid",
        detail: snap.message ?? `${formatNaira(snap.paidKobo)} arrived but ${formatNaira(payIn.amountExpectedKobo)} was expected; it was returned to the payer.`,
        amountKobo: snap.paidKobo,
        koraReference: reference,
        signature,
      });
    }
    // The same preference reverses an overpayment in full, too.
    if (snap.paymentEvent === "overpayment" && snap.paidKobo !== null && snap.paidKobo > payIn.amountExpectedKobo && !(await reported("charge.overpaid", snap.paidKobo))) {
      await orderEvent(tx, order.id, {
        kind: "kora",
        title: "charge.overpaid",
        detail: snap.message ?? `${formatNaira(snap.paidKobo)} arrived but ${formatNaira(payIn.amountExpectedKobo)} was expected; it was returned to the payer.`,
        amountKobo: snap.paidKobo,
        koraReference: reference,
        signature,
      });
    }
    return { changed: false, followUp: null, orderId: order.id };
  });
}

async function afterCredit(tx: Tx, order: Order, cause: Cause, accountFullyPaid: boolean): Promise<ApplyResult> {
  const dueKobo = buyerPaysKobo(order);
  if (order.amountAcceptedKobo >= dueKobo) {
    if (order.status === "AWAITING_PAYMENT" || order.status === "UNDERPAID") {
      const held = await transition(tx, order, "HELD", cause);
      await issueHandoverCode(tx, held);
      return { changed: true, followUp: { kind: "DISPATCH_STAGE_1" }, orderId: order.id };
    }
    return { changed: true, followUp: null, orderId: order.id };
  }
  const shortfallKobo = dueKobo - order.amountAcceptedKobo;
  if (accountFullyPaid && order.status === "AWAITING_PAYMENT") {
    // A planned instalment, not an underpayment: this account received everything it asked for.
    await orderEvent(tx, order.id, {
      kind: "info",
      title: "Transfer received",
      detail: `${formatNaira(order.amountAcceptedKobo)} of ${formatNaira(dueKobo)} received. Each account takes up to ₦1,000,000, so the next account is for ${formatNaira(shortfallKobo)}.`,
      amountKobo: shortfallKobo,
    });
    return { changed: true, followUp: { kind: "NEXT_INSTALMENT", remainingKobo: shortfallKobo }, orderId: order.id };
  }
  if (accountFullyPaid && order.status === "UNDERPAID") {
    // The top-up account was paid in full but Kora's cap kept it below the whole shortfall.
    await orderEvent(tx, order.id, {
      kind: "info",
      title: "Transfer received",
      detail: `${formatNaira(order.amountAcceptedKobo)} of ${formatNaira(dueKobo)} received. Each account takes up to ₦1,000,000, so the next account is for ${formatNaira(shortfallKobo)}.`,
      amountKobo: shortfallKobo,
    });
    return { changed: true, followUp: { kind: "TOP_UP", shortfallKobo }, orderId: order.id };
  }
  if (order.status === "AWAITING_PAYMENT") await transition(tx, order, "UNDERPAID", { ...cause, note: `short ${formatNaira(shortfallKobo)}` });
  await orderEvent(tx, order.id, {
    kind: "error",
    title: `${formatNaira(shortfallKobo)} short.`,
    detail: `We received ${formatNaira(order.amountAcceptedKobo)}. Nothing goes to the vendor until the full amount is here.`,
    amountKobo: shortfallKobo,
  });
  return { changed: true, followUp: { kind: "TOP_UP", shortfallKobo }, orderId: order.id };
}

/** Kora returns bank names like "wema"; show them as people say them. */
export function bankLabel(name: string | null | undefined): string {
  if (!name) return "Bank";
  const n = name.trim();
  const titled = n.charAt(0).toUpperCase() + n.slice(1);
  return /bank/i.test(titled) ? titled : `${titled} Bank`;
}

function spaced(account: string): string {
  return account.replace(/^(\d{3})(\d{3})(\d+)$/, "$1 $2 $3");
}

/**
 * The one entry point for "what does Kora say about this charge?" — used by the webhook worker,
 * the reconciliation poller and the Re-check button alike.
 */
export async function reconcileCharge(reference: string, cause: Cause): Promise<ApplyResult> {
  const payIn = await db().payIn.findUnique({ where: { reference }, select: { provider: true } });
  if (!payIn) throw new UnknownReferenceError(reference);
  const q = await providerFor(payIn.provider).queryCharge(reference);
  const result = await applyChargeSnapshot(reference, q.data, q.raw, cause);
  await runFollowUp(result, cause);
  return result;
}

export async function runFollowUp(result: ApplyResult, cause: Cause): Promise<void> {
  const f = result.followUp;
  if (!f) return;
  try {
    if (f.kind === "DISPATCH_STAGE_1") {
      await dispatchStage(result.orderId, "STAGE_1", cause);
      void notifyBuyerHandoverCode(result.orderId);
    }
    if (f.kind === "TOP_UP" && f.shortfallKobo > 0n) await ensureOpenPayIn(result.orderId, f.shortfallKobo, "top-up", cause);
    if (f.kind === "NEXT_INSTALMENT" && f.remainingKobo > 0n) await ensureOpenPayIn(result.orderId, f.remainingKobo, "instalment", cause);
  } catch (err) {
    // The money state is already committed; the poller's self-heal pass retries this follow-up.
    log.error({ err, orderId: result.orderId, followUp: f.kind }, "follow-up after charge failed");
    await transaction((tx) =>
      orderEvent(tx, result.orderId, {
        kind: "error",
        title: f.kind === "DISPATCH_STAGE_1" ? "Stage 1 not sent yet" : "Couldn't open an account for the rest",
        detail: isProviderError(err) ? err.userMessage : "Something went wrong; ProcureAI will retry automatically.",
      }),
    );
  }
}

/** Opens a new account only if the order has no PROCESSING pay-in already. */
export async function ensureOpenPayIn(orderId: string, amountKobo: Kobo, kind: PayInKind, cause: Cause): Promise<PayIn | null> {
  const open = await db().payIn.findFirst({ where: { orderId, status: "PROCESSING" } });
  if (open) return null;
  return openPayIn(orderId, amountKobo, kind, cause);
}
