import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dispatchStage, reconcilePayout, sandboxPayoutIsStuck, SIMULATED_NOTE } from "@/lib/domain/payouts";
import { fundOrder, makeOrderFixture } from "../helpers/factories";
import { useKoraDouble } from "../helpers/kora";

/**
 * Kora's sandbox leaves test payouts on "processing" for good, which strands a visitor's demo purchase before
 * the delivery code. A demo purchase on a test key may finish such a transfer itself, and says so. A real
 * purchase only ever moves on the provider's word.
 */

const double = useKoraDouble();
const system = { type: "SYSTEM" as const, id: "test" };

async function stuckPayout(opts: { demo: boolean; ageMs: number }) {
  double.settlePayoutsOnQuery = false;
  const f = await makeOrderFixture({ amountKobo: 126_000_000n });
  await db().request.update({ where: { id: f.request.id }, data: { isDemo: opts.demo } });
  await fundOrder(f.order.id, 126_000_000n);
  await dispatchStage(f.order.id, "STAGE_1", system);
  const payout = await db().payout.findFirstOrThrow({ where: { orderId: f.order.id } });
  await db().payout.update({ where: { id: payout.id }, data: { createdAt: new Date(Date.now() - opts.ageMs) } });
  await reconcilePayout(payout.reference, system);
  const after = await db().payout.findUniqueOrThrow({ where: { id: payout.id } });
  const events = await db().orderEvent.findMany({ where: { orderId: f.order.id, title: "transfer.success" } });
  return { status: after.status, events };
}

describe("a test transfer the sandbox never finishes", () => {
  it("is finished for a demo purchase after 30 seconds, and the timeline says the demo did it", async () => {
    const r = await stuckPayout({ demo: true, ageMs: 60_000 });
    expect(r.status).toBe("SUCCESS");
    expect(r.events.map((e) => e.detail).join()).toContain(SIMULATED_NOTE);
  });

  it("is left alone while it is still young", async () => {
    expect((await stuckPayout({ demo: true, ageMs: 5_000 })).status).toBe("PENDING");
  });

  it("is never finished for a real purchase, however old", async () => {
    expect((await stuckPayout({ demo: false, ageMs: 3_600_000 })).status).toBe("PENDING");
  });

  it("needs a test key, and spares the account that is meant to fail", () => {
    const base = { demo: true, testKey: true, ageMs: 60_000, bankCode: "033" };
    expect(sandboxPayoutIsStuck(base)).toBe(true);
    expect(sandboxPayoutIsStuck({ ...base, testKey: false })).toBe(false);
    expect(sandboxPayoutIsStuck({ ...base, bankCode: "035" })).toBe(false);
  });
});
