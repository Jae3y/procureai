import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { env } from "@/lib/env";

/**
 * Daily growth numbers for the owner's local Growth Engine (GET /api/internal/growth-stats). Aggregate counts only:
 * nothing here may ever carry an email, name, phone or id. The same JSON shape is served by every product.
 */

export const TIMEZONE = "Africa/Lagos";
/** Lagos is UTC+1 all year (no daylight saving). */
const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ACTIVATION_DEFINITION =
  "A buyer account (not one opened by the vendor registration form) is activated on the Africa/Lagos day it creates its first real (non-demo) purchase request.";

export type GrowthStats = {
  product: "procureai";
  date: string;
  timezone: typeof TIMEZONE;
  signups: number;
  signups_by_method: { email: number; google: number };
  signups_by_source: Record<string, number>;
  /** Buyer sign-ups per utm_content (the Growth Engine's post id), per utm_campaign and per creator ref code. */
  signups_by_content: Record<string, number>;
  signups_by_campaign: Record<string, number>;
  signups_by_ref: Record<string, number>;
  /**
   * Buyer sign-ups plus vendor registrations of the day, per answer to "How did you hear about us?" (founder, search, friend,
   * social, other, ...; "unknown" when skipped). The free-text note is never included.
   */
  signups_by_heard_from: Record<string, number>;
  vendor_signups: number;
  /** Founding Vendor registrations per creator ref code and per utm_content. */
  vendor_signups_by_ref: Record<string, number>;
  vendor_signups_by_content: Record<string, number>;
  activations: number;
  activation_definition: string;
  purchases: number;
  revenue_minor: number;
  /** revenue_minor per buyer's creator ref code, from verified live Kora pay-ins only: always {} while payments run in test mode. */
  revenue_by_ref_minor: Record<string, number>;
  currency: "NGN";
  payments_mode: "live" | "test";
  totals: { users: number; activated_users: number; paying_customers: number; vendors: number };
  generated_at: string;
};

/** A real calendar date in YYYY-MM-DD form (2026-02-30 is refused), or null. */
export function parseDay(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : null;
}

/** Yesterday, as a calendar date in Lagos. */
export function yesterdayInLagos(now: Date): string {
  return new Date(now.getTime() + LAGOS_OFFSET_MS - DAY_MS).toISOString().slice(0, 10);
}

/** The Lagos calendar day as a UTC instant range [start, end): 00:00 in Lagos is 23:00 UTC the evening before. */
export function lagosDayRange(day: string): { start: Date; end: Date } {
  const start = new Date(new Date(`${day}T00:00:00Z`).getTime() - LAGOS_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/**
 * The people counted in signups, users, activations and paying customers: every account except those opened for a
 * vendor profile (counted once, in vendor_signups). Accounts from before signupMethod was kept are recognised by shape:
 * a vendor-form account had a vendor profile, no Google id and no "buy/sell" answer, which the buyer form always asks.
 */
const BUYER_ACCOUNT = Prisma.sql`(a."signupMethod" IS DISTINCT FROM 'vendor'
  AND NOT (a."signupMethod" IS NULL AND a."vendorContactId" IS NOT NULL AND a."googleSub" IS NULL AND a."intent" IS NULL))`;

type NewAccount = {
  signupMethod: string | null;
  google: boolean;
  utmSource: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  ref: string | null;
  heardFrom: string | null;
  referrerHost: string | null;
};

/** A source key the endpoint may show: a short tag. Anything else (a long string, or a run of digits like a phone number) is "other". */
export function sourceKey(a: Pick<NewAccount, "utmSource" | "heardFrom" | "referrerHost">): string {
  const raw = a.utmSource ?? a.heardFrom?.toLowerCase() ?? a.referrerHost;
  if (!raw) return "unknown";
  return /^[a-z][a-z0-9._-]{0,31}$/.test(raw) && !/\d{5,}/.test(raw) ? raw : "other";
}

/** The answer to "How did you hear about us?" as a key the endpoint may show: a short lower-case tag, "unknown" when skipped. */
export function heardFromKey(raw: string | null | undefined): string {
  if (!raw) return "unknown";
  const v = raw.toLowerCase();
  return /^[a-z]{1,12}$/.test(v) ? v : "other";
}

/**
 * A campaign, post-id or ref key the endpoint may show: at most 80 characters of a-z 0-9 . _ ~ + - starting with a
 * letter or digit; "unknown" when the sign-up had none. Anything else, or a run of 10+ digits (a phone number), is "other".
 */
export function tagKey(raw: string | null | undefined): string {
  if (!raw) return "unknown";
  return /^[a-z0-9][a-z0-9._~+-]{0,79}$/.test(raw) && !/\d{10,}/.test(raw) ? raw : "other";
}

function countBy<T>(rows: readonly T[], key: (row: T) => string): Record<string, number> {
  const m = new Map<string, number>();
  for (const row of rows) m.set(key(row), (m.get(key(row)) ?? 0) + 1);
  return Object.fromEntries(m);
}

/** A kobo sum as a JSON number, refused rather than rounded past a safe integer (about ₦90 trillion). */
function exactMinor(v: bigint): number {
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("revenue_minor is too large to send as an exact JSON number");
  return Number(v);
}

export async function growthStats(day: string, now: Date = new Date()): Promise<GrowthStats> {
  const { start, end } = lagosDayRange(day);
  const e = env();
  const paymentsMode = e.koraMode === "test" || e.DEMO_MODE ? "test" : "live";

  // One snapshot for every count, so a sign-up or payment landing mid-read can't show in one number and not another.
  const { newAccounts, newVendors, vendors, accountRows, purchaseRows, refRevenueRows } = await db().$transaction(
    async (tx) => {
      const newAccounts = await tx.$queryRaw<NewAccount[]>`
        SELECT a."signupMethod", (a."googleSub" IS NOT NULL AND a."passwordHash" IS NULL) AS google,
          a."utmSource", a."utmCampaign", a."utmContent", a."ref", a."heardFrom", a."referrerHost"
        FROM "Account" a
        WHERE a."createdAt" >= ${start} AND a."createdAt" < ${end} AND ${BUYER_ACCOUNT}`;
      const newVendors = await tx.vendorContact.findMany({
        where: { registeredAt: { gte: start, lt: end }, isDemo: false },
        select: { utmContent: true, ref: true, heardFrom: true },
      });
      const vendors = await tx.vendorContact.count({ where: { registeredAt: { not: null }, isDemo: false } });
      // Per buyer account: when its first real request was made, and whether any real order of its reached HELD.
      const accountRows = await tx.$queryRaw<Array<{ users: number; activations: number; activated: number; paying: number }>>`
        WITH acc AS (
          SELECT a.id,
            (SELECT min(r."createdAt") FROM "Request" r WHERE r."buyerId" = a."buyerId" AND r."isDemo" = false) AS first_request_at,
            EXISTS (
              SELECT 1 FROM "Request" r JOIN "Order" o ON o."requestId" = r.id
              WHERE r."buyerId" = a."buyerId" AND r."isDemo" = false
                AND EXISTS (SELECT 1 FROM "OrderTransition" t WHERE t."orderId" = o.id AND t."toState" = 'HELD')
            ) AS paid
          FROM "Account" a
          WHERE ${BUYER_ACCOUNT}
        )
        SELECT count(*)::int AS users,
          count(*) FILTER (WHERE first_request_at >= ${start} AND first_request_at < ${end})::int AS activations,
          count(first_request_at)::int AS activated,
          count(*) FILTER (WHERE paid)::int AS paying
        FROM acc`;
      const purchaseRows = await tx.$queryRaw<Array<{ n: number; minor: bigint }>>`
        SELECT count(*)::int AS n, coalesce(sum(o."amountKobo"), 0)::bigint AS minor
        FROM "Order" o
        JOIN "Request" r ON r.id = o."requestId"
        JOIN (SELECT "orderId", min("at") AS held_at FROM "OrderTransition" WHERE "toState" = 'HELD' GROUP BY "orderId") h ON h."orderId" = o.id
        WHERE r."isDemo" = false AND h.held_at >= ${start} AND h.held_at < ${end}`;
      // The same purchases, per the buyer's creator ref, counting only orders a successful live Kora pay-in paid for.
      // In test mode (sandbox keys or DEMO_MODE) nothing is real money, so nothing is read.
      const refRevenueRows =
        paymentsMode === "live"
          ? await tx.$queryRaw<Array<{ ref: string | null; minor: bigint }>>`
        SELECT a."ref", coalesce(sum(o."amountKobo"), 0)::bigint AS minor
        FROM "Order" o
        JOIN "Request" r ON r.id = o."requestId"
        JOIN "Account" a ON a."buyerId" = r."buyerId"
        JOIN (SELECT "orderId", min("at") AS held_at FROM "OrderTransition" WHERE "toState" = 'HELD' GROUP BY "orderId") h ON h."orderId" = o.id
        WHERE r."isDemo" = false AND h.held_at >= ${start} AND h.held_at < ${end}
          AND EXISTS (SELECT 1 FROM "PayIn" p WHERE p."orderId" = o.id AND p."provider" = 'kora' AND p."status" = 'SUCCESS')
        GROUP BY a."ref"`
          : [];
      return { newAccounts, newVendors, vendors, accountRows, purchaseRows, refRevenueRows };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15_000 },
  );

  const byMethod = { email: 0, google: 0 };
  const bySource = new Map<string, number>();
  for (const a of newAccounts) {
    // Accounts from before signupMethod was kept: a Google account with no password was opened with Google.
    const method = a.signupMethod === "google" || (a.signupMethod === null && a.google) ? "google" : "email";
    byMethod[method] += 1;
    const source = sourceKey(a);
    bySource.set(source, (bySource.get(source) ?? 0) + 1);
  }

  // The contract wants JSON numbers. Sums stay exact BigInt until here (exactMinor).
  const revenueByRef = new Map<string, bigint>();
  for (const row of refRevenueRows) {
    const key = tagKey(row.ref);
    revenueByRef.set(key, (revenueByRef.get(key) ?? 0n) + row.minor);
  }

  return {
    product: "procureai",
    date: day,
    timezone: TIMEZONE,
    signups: newAccounts.length,
    signups_by_method: byMethod,
    signups_by_source: Object.fromEntries(bySource),
    signups_by_content: countBy(newAccounts, (a) => tagKey(a.utmContent)),
    signups_by_campaign: countBy(newAccounts, (a) => tagKey(a.utmCampaign)),
    signups_by_ref: countBy(newAccounts, (a) => tagKey(a.ref)),
    signups_by_heard_from: countBy([...newAccounts, ...newVendors], (r) => heardFromKey(r.heardFrom)),
    vendor_signups: newVendors.length,
    vendor_signups_by_ref: countBy(newVendors, (v) => tagKey(v.ref)),
    vendor_signups_by_content: countBy(newVendors, (v) => tagKey(v.utmContent)),
    activations: accountRows[0]?.activations ?? 0,
    activation_definition: ACTIVATION_DEFINITION,
    purchases: purchaseRows[0]?.n ?? 0,
    revenue_minor: exactMinor(purchaseRows[0]?.minor ?? 0n),
    revenue_by_ref_minor: Object.fromEntries([...revenueByRef].map(([k, v]) => [k, exactMinor(v)])),
    currency: "NGN",
    payments_mode: paymentsMode,
    totals: { users: accountRows[0]?.users ?? 0, activated_users: accountRows[0]?.activated ?? 0, paying_customers: accountRows[0]?.paying ?? 0, vendors },
    generated_at: now.toISOString(),
  };
}
