import type { Kobo } from "@/lib/money";

/**
 * ProcureAI's fees (revenue model v2, in procureai-notes/docs/internal/MARKETPLACE-PLAN.md). Wired into
 * order approval, payouts, and ledger booking, and gated behind FEES_ENABLED=true (off until the payment
 * provider's written rate card, updated terms, and legal review are in place; demos always stay free).
 *
 * All amounts are integer kobo. Fees are rounded to the nearest whole naira so buyers and sellers see clean numbers.
 */

/** Buyer protection fee: tax-style bands, so each rate applies only to the slice of the order inside its band. No cap. */
export const BUYER_BANDS: ReadonlyArray<{ upToKobo: Kobo | null; rateBp: number }> = [
  { upToKobo: 10_000_000n, rateBp: 400 }, // first ₦100,000: 4%
  { upToKobo: 100_000_000n, rateBp: 250 }, // up to ₦1,000,000: 2.5%
  { upToKobo: 1_000_000_000n, rateBp: 150 }, // up to ₦10,000,000: 1.5%
  { upToKobo: null, rateBp: 100 }, // above that: 1%
];
export const MIN_BUYER_FEE_KOBO = 30_000n; // ₦300
/** ProcureAI Plus halves only the first band (4% → 2%), so a member saves at most ₦2,000 an order, however large the order. */
export const PLUS_FIRST_BAND_RATE_BP = 200;
export const SELLER_FEE_BP = 200; // 2% of what the seller is paid
export const FOUNDING_SELLER_FREE_MONTHS = 6;
export const PLUS_PRICE_MONTHLY_KOBO = 300_000n; // ₦3,000
export const PLUS_PRICE_YEARLY_KOBO = 3_000_000n; // ₦30,000

const NAIRA = 100n;

function roundToNaira(kobo: bigint): bigint {
  return ((kobo + NAIRA / 2n) / NAIRA) * NAIRA;
}

function rateOf(bp: number, kobo: bigint): bigint {
  return (kobo * BigInt(bp) + 5_000n) / 10_000n; // half-up
}

export function buyerProtectionFee(orderKobo: Kobo, opts: { plus?: boolean } = {}): Kobo {
  if (orderKobo <= 0n) return 0n;
  let fee = 0n;
  let from = 0n;
  for (const [i, band] of BUYER_BANDS.entries()) {
    const to = band.upToKobo === null || orderKobo < band.upToKobo ? orderKobo : band.upToKobo;
    if (to > from) {
      const bp = opts.plus && i === 0 ? PLUS_FIRST_BAND_RATE_BP : band.rateBp;
      fee += rateOf(bp, to - from);
    }
    if (band.upToKobo === null || orderKobo <= band.upToKobo) break;
    from = band.upToKobo;
  }
  const rounded = roundToNaira(fee);
  return rounded < MIN_BUYER_FEE_KOBO ? MIN_BUYER_FEE_KOBO : rounded;
}

/** What the seller pays on a payout. Founding sellers pay nothing for their first months. */
export function sellerFee(payoutKobo: Kobo, opts: { foundingUntil?: Date | null; now?: Date } = {}): Kobo {
  if (payoutKobo <= 0n) return 0n;
  if (opts.foundingUntil && opts.foundingUntil > (opts.now ?? new Date())) return 0n;
  return roundToNaira(rateOf(SELLER_FEE_BP, payoutKobo));
}

/** FEES_STARTED_AT ("2027-01-15", or empty) as a date. */
export function parseFeesStart(value: string): Date | null {
  return value ? new Date(value) : null;
}

/**
 * When a founding seller's free months end. They run from the later of sign-up and the day fees started, so a
 * seller who joined while fees were still off gets all six months once fees begin (what the sign-up page promises).
 * With no start day set, they run from sign-up.
 */
export function foundingFeeHolidayEnds(registeredAt: Date, feesStartedAt?: Date | null): Date {
  const d = new Date(feesStartedAt && feesStartedAt > registeredAt ? feesStartedAt : registeredAt);
  d.setUTCMonth(d.getUTCMonth() + FOUNDING_SELLER_FREE_MONTHS);
  return d;
}

/** The most Plus saves a member on one order. Used to check the subscription pays for itself: ₦3,000 covers two such orders. */
export function plusSavingOnOrder(orderKobo: Kobo): Kobo {
  return buyerProtectionFee(orderKobo) - buyerProtectionFee(orderKobo, { plus: true });
}

/** What the buyer pays for an order: the vendor's quote plus the buyer protection fee. */
export function buyerPaysKobo(order: { amountKobo: Kobo; buyerFeeKobo: Kobo }): Kobo {
  return order.amountKobo + order.buyerFeeKobo;
}

/** What the vendor receives across both stages: the quote less the seller fee. */
export function sellerGetsKobo(order: { amountKobo: Kobo; sellerFeeKobo: Kobo }): Kobo {
  return order.amountKobo - order.sellerFeeKobo;
}

export type OrderFees = { buyerFeeKobo: Kobo; sellerFeeKobo: Kobo };

/**
 * The fees for a new order, worked out once at approval and stored on the order. Off (both zero) while
 * FEES_ENABLED is false and for demo purchases. Plus members get the lower first band; a founding seller pays
 * no seller fee for their first months.
 */
export function feesForOrder(input: {
  enabled: boolean;
  isDemo: boolean;
  amountKobo: Kobo;
  buyerIsPlus: boolean;
  seller: { foundingNumber: number | null; registeredAt: Date | null } | null;
  /** The day fees were switched on (FEES_STARTED_AT); founding sellers' free months count from it. */
  feesStartedAt?: Date | null;
  now?: Date;
}): OrderFees {
  if (!input.enabled || input.isDemo) return { buyerFeeKobo: 0n, sellerFeeKobo: 0n };
  const foundingUntil = input.seller?.foundingNumber != null && input.seller.registeredAt ? foundingFeeHolidayEnds(input.seller.registeredAt, input.feesStartedAt) : null;
  return {
    buyerFeeKobo: buyerProtectionFee(input.amountKobo, { plus: input.buyerIsPlus }),
    sellerFeeKobo: sellerFee(input.amountKobo, { foundingUntil, ...(input.now ? { now: input.now } : {}) }),
  };
}
