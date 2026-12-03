import { db } from "@/lib/db";
import { TRACK_RECORD_ORDERS } from "./approve";

/**
 * A vendor's record on ProcureAI: what they won, what they were paid, and how reliably they delivered.
 * It is computed from real (non-demo) orders only, never typed in by the vendor or paid for, so it is
 * something a vendor can show a bank or a bigger buyer, and the same facts feed the recommendation.
 *
 * Reliability = completed ÷ (completed + disputed + refunded). An order still in progress counts as
 * neither, so a vendor is never marked down for work that is not finished yet.
 */

/** Reliability a vendor must keep, with at least TRACK_RECORD_ORDERS completed orders, to count as proven. */
export const PROVEN_MIN_RELIABILITY_PCT = 90;

export type VendorRecord = {
  ordersWon: number;
  completed: number;
  inProgress: number;
  problems: number;
  /** Money that actually reached the vendor's account (successful payouts), in kobo. */
  receivedKobo: bigint;
  /** Of the orders where the vendor marked delivery, how many were on or before the buyer's deadline. */
  deliveredOnTime: number;
  delivered: number;
  /** null until the vendor has at least one finished order. */
  reliabilityPct: number | null;
  proven: boolean;
};

export const EMPTY_RECORD: VendorRecord = {
  ordersWon: 0,
  completed: 0,
  inProgress: 0,
  problems: 0,
  receivedKobo: 0n,
  deliveredOnTime: 0,
  delivered: 0,
  reliabilityPct: null,
  proven: false,
};

const PROBLEM_STATUSES = new Set(["DISPUTED", "REFUNDED"]);
/** Orders that never got going (the buyer did not pay) say nothing about the vendor either way. */
const NOT_STARTED = new Set(["CREATED", "AWAITING_PAYMENT", "UNDERPAID"]);
/** A deadline is a calendar day in Lagos (UTC+1): it ends at 23:00 UTC of that date. */
const DEADLINE_ENDS_AFTER_MS = 23 * 3_600_000;

export function summarise(
  orders: ReadonlyArray<{ status: string; deliveredAt: Date | null; deadline: Date; payouts: ReadonlyArray<{ status: string; amountKobo: bigint }> }>,
): VendorRecord {
  let completed = 0;
  let problems = 0;
  let inProgress = 0;
  let ordersWon = 0;
  let delivered = 0;
  let deliveredOnTime = 0;
  let receivedKobo = 0n;
  for (const o of orders) {
    if (NOT_STARTED.has(o.status)) continue;
    ordersWon += 1;
    if (o.status === "COMPLETE") completed += 1;
    else if (PROBLEM_STATUSES.has(o.status)) problems += 1;
    else inProgress += 1;
    if (o.deliveredAt) {
      delivered += 1;
      if (o.deliveredAt.getTime() <= o.deadline.getTime() + DEADLINE_ENDS_AFTER_MS) deliveredOnTime += 1;
    }
    for (const p of o.payouts) if (p.status === "SUCCESS") receivedKobo += p.amountKobo;
  }
  const finished = completed + problems;
  const reliabilityPct = finished === 0 ? null : Math.round((completed / finished) * 100);
  return {
    ordersWon,
    completed,
    inProgress,
    problems,
    receivedKobo,
    deliveredOnTime,
    delivered,
    reliabilityPct,
    proven: completed >= TRACK_RECORD_ORDERS && reliabilityPct !== null && reliabilityPct >= PROVEN_MIN_RELIABILITY_PCT,
  };
}

/** Records for several directory entries at once (what the recommendation needs), keyed by contact id. */
export async function vendorRecords(contactIds: readonly string[]): Promise<Map<string, VendorRecord>> {
  const out = new Map<string, VendorRecord>();
  if (contactIds.length === 0) return out;
  const rows = await db().order.findMany({
    where: { vendor: { contactId: { in: [...contactIds] } }, request: { isDemo: false } },
    select: {
      status: true,
      deliveredAt: true,
      request: { select: { deadline: true } },
      vendor: { select: { contactId: true } },
      payouts: { select: { status: true, amountKobo: true } },
    },
  });
  const grouped = new Map<string, Array<(typeof rows)[number]>>();
  for (const r of rows) {
    const id = r.vendor.contactId;
    if (!id) continue;
    grouped.set(id, [...(grouped.get(id) ?? []), r]);
  }
  for (const id of contactIds) {
    out.set(id, summarise((grouped.get(id) ?? []).map((r) => ({ status: r.status, deliveredAt: r.deliveredAt, deadline: r.request.deadline, payouts: r.payouts }))));
  }
  return out;
}

export async function vendorRecord(contactId: string): Promise<VendorRecord> {
  return (await vendorRecords([contactId])).get(contactId) ?? EMPTY_RECORD;
}

/** Directory entries this buyer has already received a completed order from (never a demo one). */
export async function previousSellersOf(buyerId: string): Promise<Set<string>> {
  const rows = await db().order.findMany({
    where: { status: "COMPLETE", request: { buyerId, isDemo: false }, vendor: { contactId: { not: null } } },
    select: { vendor: { select: { contactId: true } } },
  });
  return new Set(rows.flatMap((r) => (r.vendor.contactId ? [r.vendor.contactId] : [])));
}
