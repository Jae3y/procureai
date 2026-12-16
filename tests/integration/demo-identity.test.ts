import { beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { FlowDriver } from "../helpers/flow-driver";
import { useKoraDouble } from "../helpers/kora";

/**
 * A visitor's demo purchase must finish even when Kora's identity service is down, so its vendor checks are
 * simulated and labelled. A real purchase is always checked with Kora.
 */

const double = useKoraDouble();
const IDENTITY = ["POST /identities/ng/cac", "POST /identities/ng/bank-account-basic"] as const;
const identityCalls = () => IDENTITY.reduce((n, endpoint) => n + double.callsTo(endpoint), 0);

async function purchase(demo: boolean) {
  process.env.DEMO_MODE = String(demo);
  resetEnvCache();
  const d = new FlowDriver();
  await d.seedDirectory();
  return d.verifyAndRecommend(await d.createAndQuote());
}

beforeEach(() => {
  process.env.ADMIN_TOKEN = "integration-admin-token-0123456789";
});

describe("identity checks on a demo purchase", () => {
  it("never calls Kora, still passes and fails the right vendors, and says the result is simulated", async () => {
    const view = await purchase(true);
    expect(identityCalls()).toBe(0);
    expect(view.simulatedIdentity).toBe(true);
    expect(view.checks.every((c) => c.simulated)).toBe(true);
    expect(view.checks.map((c) => c.verdict).sort()).toEqual(["FAILED", "VERIFIED", "VERIFIED"]);
    expect(view.recommendation?.chosenLabel).toBeTruthy();
  });

  it("leaves a real purchase on Kora's own check", async () => {
    const view = await purchase(false);
    expect(identityCalls()).toBeGreaterThan(0);
    expect(view.simulatedIdentity).toBe(false);
    expect(view.checks.some((c) => c.simulated)).toBe(false);
  });
});
