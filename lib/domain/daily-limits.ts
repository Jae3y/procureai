import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatNaira, type Kobo } from "@/lib/money";
import { DomainError } from "./errors";

/**
 * Kora limits a new account per day (Tier 1: NGN 1,000,000 collected and NGN 500,000 paid out). These helpers keep
 * ProcureAI inside them so nothing is accepted or sent that Kora would refuse. Both limits default to off (0) and are
 * set with KORA_DAILY_COLLECTION_NAIRA / KORA_DAILY_PAYOUT_NAIRA. The window is a rolling 24 hours, which is never
 * looser than any calendar day Kora might count.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

type Client = Pick<ReturnType<typeof db>, "payout" | "payIn">;

export function dailyPayoutCapKobo(): Kobo | null {
  const n = env().KORA_DAILY_PAYOUT_NAIRA;
  return n > 0 ? BigInt(n) * 100n : null;
}

export function dailyCollectionCapKobo(): Kobo | null {
  const n = env().KORA_DAILY_COLLECTION_NAIRA;
  return n > 0 ? BigInt(n) * 100n : null;
}

/** Payouts sent in the last 24 hours that count against the limit: waiting for an answer, or paid. Failed ones don't. */
export async function payoutsInLastDay(client: Client = db(), now: Date = new Date()): Promise<Kobo> {
  const r = await client.payout.aggregate({
    _sum: { amountKobo: true },
    where: { status: { in: ["PENDING", "SUCCESS"] }, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
  });
  return r._sum.amountKobo ?? 0n;
}

/** Collection accounts opened in the last 24 hours that are still open or paid. Expired and failed ones free their room. */
export async function collectionsInLastDay(client: Client = db(), now: Date = new Date()): Promise<Kobo> {
  const r = await client.payIn.aggregate({
    _sum: { amountExpectedKobo: true },
    where: { status: { in: ["PROCESSING", "SUCCESS"] }, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
  });
  return r._sum.amountExpectedKobo ?? 0n;
}

/**
 * Before an order is approved: refuse one whose payment alone is over the daily collection limit (it could never be
 * taken), and one that would push today's collections over it (try again tomorrow). No-op when no limit is set.
 */
export async function assertWithinDailyCollection(buyerPaysKobo: Kobo, client: Client = db(), now: Date = new Date()): Promise<void> {
  const cap = dailyCollectionCapKobo();
  if (cap === null) return;
  if (buyerPaysKobo > cap) {
    throw new DomainError("order_too_large", `For now ProcureAI can protect orders up to ${formatNaira(cap)}. This one is ${formatNaira(buyerPaysKobo)}; split it into smaller orders.`, 409);
  }
  const used = await collectionsInLastDay(client, now);
  if (used + buyerPaysKobo > cap) {
    throw new DomainError("daily_limit", "ProcureAI has reached its limit for new protected orders for today. Please try again tomorrow, or ask the seller for a smaller order.", 409);
  }
}
