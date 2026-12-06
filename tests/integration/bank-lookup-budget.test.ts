import { afterEach, describe, expect, it } from "vitest";
import { takeLookupBudget } from "@/lib/domain/bank-check";
import { resetEnvCache } from "@/lib/env";

function setCap(n: string | undefined) {
  if (n === undefined) delete process.env.VENDOR_BANK_LOOKUPS_PER_DAY;
  else process.env.VENDOR_BANK_LOOKUPS_PER_DAY = n;
  resetEnvCache();
}

afterEach(() => setCap(undefined));

describe("seller sign-up bank lookup: site-wide daily budget", () => {
  it("allows lookups up to the daily cap, then says no instead of failing", async () => {
    setCap("3");
    const answers = [await takeLookupBudget(), await takeLookupBudget(), await takeLookupBudget(), await takeLookupBudget(), await takeLookupBudget()];
    expect(answers).toEqual([true, true, true, false, false]);
  });

  it("a cap of 0 turns the live lookup off", async () => {
    setCap("0");
    expect(await takeLookupBudget()).toBe(false);
  });

  it("starts with a sensible default that lets real sign-ups through", async () => {
    setCap(undefined);
    expect(await takeLookupBudget()).toBe(true);
  });
});
