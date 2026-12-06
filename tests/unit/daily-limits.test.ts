import { afterEach, describe, expect, it } from "vitest";
import { assertPayableInStages } from "@/lib/domain/approve";
import { resetEnvCache } from "@/lib/env";

const saved = { ...process.env };
function setLimits(vars: Record<string, string>) {
  Object.assign(process.env, vars);
  resetEnvCache();
}
afterEach(() => {
  process.env = { ...saved };
  resetEnvCache();
});

const naira = (n: number) => BigInt(n) * 100n;

describe("daily payout limit at approval", () => {
  it("accepts an order whose stages each fit inside one day's allowance", () => {
    setLimits({ KORA_DAILY_PAYOUT_NAIRA: "500000", KORA_MAX_PAYOUT_NAIRA: "500000" });
    expect(() => assertPayableInStages(naira(700_000), 3000)).not.toThrow(); // stages 210,000 + 490,000
  });

  it("refuses an order whose bigger stage could never fit, and says the largest size that would", () => {
    setLimits({ KORA_DAILY_PAYOUT_NAIRA: "500000", KORA_MAX_PAYOUT_NAIRA: "500000" });
    expect(() => assertPayableInStages(naira(800_000), 3000)).toThrow(/up to ₦714,285/); // 70% of 800,000 = 560,000
    expect(() => assertPayableInStages(naira(600_000), 1000)).toThrow(/up to ₦555,555/); // new seller: 90% second stage
  });

  it("does nothing when no daily limit is set", () => {
    setLimits({ KORA_DAILY_PAYOUT_NAIRA: "0" });
    expect(() => assertPayableInStages(naira(9_000_000), 3000)).not.toThrow();
  });
});
