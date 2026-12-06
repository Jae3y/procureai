import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { assertWithinDailyCollection } from "@/lib/domain/daily-limits";
import { openPayIn, reconcileCharge } from "@/lib/domain/payin";
import { dispatchStage } from "@/lib/domain/payouts";
import { resetEnvCache } from "@/lib/env";
import { makeOrderFixture } from "../helpers/factories";
import { useKoraDouble } from "../helpers/kora";

const double = useKoraDouble();
const user = { type: "USER" as const, id: "buyer-test" };
const naira = (n: number) => BigInt(n) * 100n;

const saved = { ...process.env };
function setLimits(vars: Record<string, string>) {
  Object.assign(process.env, vars);
  resetEnvCache();
}
afterEach(() => {
  process.env = { ...saved };
  resetEnvCache();
});

/** An order of this size whose buyer has paid in full: it is HELD and Stage 1 is attempted straight away. */
async function paidOrder(amountKobo: bigint) {
  const f = await makeOrderFixture({ amountKobo });
  const payIn = await openPayIn(f.order.id, amountKobo, "initial", user);
  double.pay(payIn.reference, amountKobo);
  await reconcileCharge(payIn.reference, user);
  return f.order;
}

const statusOf = async (id: string) => (await db().order.findUniqueOrThrow({ where: { id } })).status;

describe("Kora's daily payout limit", () => {
  it("a payout that doesn't fit today's allowance waits (once told, never failed) and goes out when there is room", async () => {
    setLimits({ KORA_DAILY_PAYOUT_NAIRA: "300000" });
    const first = await paidOrder(naira(840_000)); // Stage 1 = 252,000: fits
    expect(await statusOf(first.id)).toBe("STAGE_1_PAID");

    const second = await paidOrder(naira(840_000)); // 252,000 + 252,000 = 504,000 > 300,000: waits
    expect(await statusOf(second.id)).toBe("HELD");
    expect(await db().payout.count({ where: { orderId: second.id } })).toBe(0);

    // The background job comes back again and again; it must not repeat itself or send anything.
    for (let i = 0; i < 3; i++) {
      const r = await dispatchStage(second.id, "STAGE_1", { type: "SYSTEM", id: "poller" });
      expect(r).toMatchObject({ kind: "blocked", reason: "daily-limit" });
    }
    expect(await db().orderEvent.count({ where: { orderId: second.id, title: "Stage 1 waiting for today's payout limit" } })).toBe(1);
    expect(await statusOf(second.id)).toBe("HELD");

    // A day later the first payout no longer counts.
    await db().payout.updateMany({ data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } });
    const sent = await dispatchStage(second.id, "STAGE_1", { type: "SYSTEM", id: "poller" });
    expect(sent.kind).toBe("sent");
    expect(await statusOf(second.id)).toBe("STAGE_1_PAID");
  });

  it("with no daily limit set, nothing waits", async () => {
    const a = await paidOrder(naira(840_000));
    const b = await paidOrder(naira(840_000));
    expect(await statusOf(a.id)).toBe("STAGE_1_PAID");
    expect(await statusOf(b.id)).toBe("STAGE_1_PAID");
  });
});

describe("Kora's daily collection limit at approval", () => {
  it("refuses an order too big to ever collect, and one that would push today's collections over the limit", async () => {
    setLimits({ KORA_DAILY_COLLECTION_NAIRA: "1000000" });
    const f = await makeOrderFixture({ amountKobo: naira(840_000) });
    await openPayIn(f.order.id, naira(840_000), "initial", user); // today's collections: 840,000

    await expect(assertWithinDailyCollection(naira(2_000_000))).rejects.toMatchObject({ code: "order_too_large" });
    await expect(assertWithinDailyCollection(naira(200_000))).rejects.toMatchObject({ code: "daily_limit" });
    await expect(assertWithinDailyCollection(naira(100_000))).resolves.toBeUndefined();
  });

  it("does nothing when no collection limit is set", async () => {
    await expect(assertWithinDailyCollection(naira(50_000_000))).resolves.toBeUndefined();
  });
});
