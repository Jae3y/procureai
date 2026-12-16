import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAiFetchForTests } from "@/lib/ai/client";
import { extractSpec } from "@/lib/ai/extract";
import { normalizeQuote } from "@/lib/ai/normalize";
import { resetEnvCache } from "@/lib/env";

// A buyer is watching a spinner while their sentence is read, so a slow provider must not hold them.
const CREATED = "2026-12-16";
const COMPLETE = "300 branded T-shirts, under ₦1.5m, delivered by 6 January 2027";
const INCOMPLETE = "some branded caps for the team";

const saved = { ...process.env };
let timeouts: number[] = [];
let calls = 0;

beforeEach(() => {
  Object.assign(process.env, { AI_API_KEY: "primary-key", AI_BACKUP_API_KEY: "backup-key", AWS_BEDROCK_MODEL: "" });
  resetEnvCache();
  timeouts = [];
  calls = 0;
  const real = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    timeouts.push(ms);
    return real(ms);
  });
  setAiFetchForTests(async () => {
    calls++;
    throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  setAiFetchForTests(undefined);
  process.env = { ...saved };
  resetEnvCache();
});

describe("reading a buyer's sentence when the AI hangs", () => {
  it("asks each provider once, 3s each, when the rules already understood everything", async () => {
    const r = await extractSpec(COMPLETE, CREATED);
    expect(calls).toBe(2);
    expect(timeouts).toEqual([3000, 3000]);
    expect(r.parsedBy).toBe("FALLBACK");
    expect(r.draft).toMatchObject({ item: "Branded T-shirts", quantity: 300, deadline: "2027-01-06" });
  });

  it("gives the AI longer when the rules could not read the whole sentence", async () => {
    await extractSpec(INCOMPLETE, CREATED);
    expect(calls).toBe(2);
    expect(timeouts).toEqual([8000, 8000]);
  });
});

describe("reading a vendor's reply when the AI hangs", () => {
  const spec = { item: "Branded T-shirts", quantity: 300, budgetKobo: 150_000_000n, deadline: "2027-01-06" };

  it("asks each provider once, 4s each, when the rules already found the price", async () => {
    const r = await normalizeQuote("N4,350 per unit. Delivery within Lagos free, 50% upfront, ready in 4 days.", spec, CREATED);
    expect(timeouts).toEqual([4000, 4000]);
    expect(r.parsedBy).toBe("FALLBACK");
    expect(r.quote.unitPriceKobo).toBe(435_000n);
  });

  it("waits longer when no price could be read", async () => {
    await normalizeQuote("I fit do am, call me make we talk price", spec, CREATED);
    expect(timeouts).toEqual([10_000, 10_000]);
  });
});
