import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAiFetchForTests } from "@/lib/ai/client";
import { extractSpec } from "@/lib/ai/extract";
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
