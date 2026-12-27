import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  isComplyAdvantageConfigured,
  resetComplyAdvantageTokenCache,
  screenEntity,
  screenVendorAndDirectors,
  splitPersonName,
} from "@/lib/compliance/complyadvantage";
import { resetEnvCache } from "@/lib/env";

const originalFetch = globalThis.fetch;

function resetComplyEnv() {
  process.env.COMPLYADVANTAGE_API_KEY = "";
  process.env.COMPLYADVANTAGE_CLIENT_ID = "";
  process.env.COMPLYADVANTAGE_BASE_URL = "https://api.mesh.complyadvantage.com";
  process.env.COMPLYADVANTAGE_CONFIGURATION_ID = "01a2ac8f-4d81-7920-a298-aa032610d4c2";
  resetEnvCache();
  resetComplyAdvantageTokenCache();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
}

beforeEach(resetComplyEnv);
afterEach(resetComplyEnv);

describe("ComplyAdvantage Mesh client", () => {
  it("stays disabled and fails soft when unconfigured", async () => {
    expect(isComplyAdvantageConfigured()).toBe(false);
    const res = await screenEntity({
      type: "company",
      externalIdentifier: "vendor:v1",
      legalName: "Acme Supplies Ltd",
      country: "NG",
    });
    expect(res).toEqual({ decision: "UNAVAILABLE", internalReference: null, checked: false });
  });

  it("splits Nigerian full names cleanly and rejects single-word names", () => {
    expect(splitPersonName("Chinedu Okafor")).toEqual({ firstName: "Chinedu", lastName: "Okafor" });
    expect(splitPersonName("Adaeze Mary Nwosu")).toEqual({ firstName: "Adaeze", lastName: "Mary Nwosu" });
    expect(splitPersonName("Single")).toBeNull();
  });

  it("authenticates via POST /v3/token and screens company + directors with worst-case aggregation", async () => {
    process.env.COMPLYADVANTAGE_CLIENT_ID = "test-access-key";
    process.env.COMPLYADVANTAGE_API_KEY = "test-secret-key";
    resetEnvCache();

    const calls: Array<{ url: string; body: unknown }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, body });

      if (url.endsWith("/v3/token")) {
        return new Response(JSON.stringify({ access_token: "tok_123", expires_in: 3600 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      const payload = body as { customer?: { external_identifier?: string } };
      const extId = payload.customer?.external_identifier ?? "";
      if (extId.startsWith("director:")) {
        return new Response(
          JSON.stringify({
            customer: { identifier: "mesh_dir_1" },
            step_output: { risk_level: "HIGH", alert_count: 2 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          customer: { identifier: "mesh_comp_1" },
          step_output: { risk_level: "LOW", alert_count: 0 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const summary = await screenVendorAndDirectors({
      vendorId: "v_100",
      companyName: "Lagos Steel Ltd",
      rcNumber: "RC123456",
      directors: [{ name: "Chinedu Okafor" }, { name: "chinedu okafor" }],
    });

    expect(summary.decision).toBe("FLAGGED");
    expect(summary.checkedCount).toBe(2);
    expect(summary.internalReferences).toEqual(["mesh_comp_1", "mesh_dir_1"]);
    // Token endpoint should use access_key + secret on /v3/token
    const tokenCall = calls.find((c) => c.url.endsWith("/v3/token"));
    expect(tokenCall?.body).toEqual({ access_key: "test-access-key", secret: "test-secret-key" });
    // Screening call should include monitoring enabled
    const screenCall = calls.find((c) => c.url.includes("/v2/workflows/sync/create-and-screen"));
    expect(screenCall?.body).toMatchObject({
      monitoring: { entity_screening: { enabled: true } },
    });
  });

  it("fails soft to UNAVAILABLE when Mesh returns HTTP 500", async () => {
    process.env.COMPLYADVANTAGE_API_KEY = "direct-token";
    resetEnvCache();

    globalThis.fetch = vi.fn(async () => new Response("server error", { status: 500 })) as typeof fetch;
    const res = await screenEntity({
      type: "company",
      externalIdentifier: "vendor:v2",
      legalName: "Safe Vendor Ltd",
      country: "NG",
    });
    expect(res).toEqual({ decision: "UNAVAILABLE", internalReference: null, checked: false });
  });
});
