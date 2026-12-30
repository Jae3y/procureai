import { beforeEach, describe, expect, it, vi } from "vitest";

const getBalances = vi.fn();
const queryRaw = vi.fn();
const outboxCount = vi.fn();
const outboxFindFirst = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  db: () => ({
    $queryRaw: queryRaw,
    outbox: {
      count: outboxCount,
      findFirst: outboxFindFirst,
    },
  }),
}));

vi.mock("@/lib/kora/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/kora/client")>();
  return {
    ...actual,
    kora: () => ({ getBalances }),
  };
});

vi.mock("@/lib/http/session", () => ({
  isAdmin: () => false,
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: () => ({ koraMode: "test", SIMULATE_IDENTITY: false, AI_API_KEY: "", AI_MODEL: "" }),
  };
});

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.resetModules();
    getBalances.mockReset();
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    outboxCount.mockResolvedValue(0);
    outboxFindFirst.mockResolvedValue(null);
  });

  it("probes Kora balances with fail-fast timeout and no retries, returning 200 kora.ok=false on timeout", async () => {
    const { KoraTimeoutError } = await import("@/lib/kora/errors");
    const { KORA_HEALTH_PROBE_TIMEOUT_MS } = await import("@/lib/kora/client");
    getBalances.mockRejectedValueOnce(
      new KoraTimeoutError("GET /balances timed out after 4000ms", {
        endpoint: "GET /balances",
        correlationId: "kc_test",
      }),
    );

    const { GET } = await import("@/app/api/health/route");
    const res = await GET(new Request("http://localhost:3000/api/health"));
    const body = (await res.json()) as { status: string; db: { ok: boolean }; kora: { ok: boolean } };

    expect(res.status).toBe(200);
    expect(body).toEqual({ status: "ok", db: { ok: true }, kora: { ok: false } });
    expect(getBalances).toHaveBeenCalledWith({
      timeoutMs: KORA_HEALTH_PROBE_TIMEOUT_MS,
      retry: "never",
    });
  });
});
