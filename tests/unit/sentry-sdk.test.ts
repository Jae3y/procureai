import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const init = vi.fn();
vi.mock("@sentry/nextjs", () => ({ init, captureRequestError: vi.fn(), captureRouterTransitionStart: vi.fn() }));

beforeEach(() => {
  init.mockClear();
  vi.resetModules();
});
afterEach(() => vi.unstubAllEnvs());

describe("Sentry SDK setup", () => {
  it("is inert without a DSN, on the server, the edge and in the browser", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    await import("@/sentry.server.config");
    await import("@/sentry.edge.config");
    await import("@/instrumentation-client");
    expect(init).not.toHaveBeenCalled();
  });

  it("starts with sendDefaultPii off, no tracing and a scrubbing beforeSend once a DSN is set", async () => {
    vi.stubEnv("SENTRY_DSN", "https://key@o1.ingest.sentry.io/1");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abc1234def");
    await import("@/sentry.server.config");
    expect(init).toHaveBeenCalledTimes(1);
    const opts = init.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(opts).toMatchObject({ dsn: "https://key@o1.ingest.sentry.io/1", sendDefaultPii: false, release: "abc1234def", tracesSampleRate: 0 });
    expect(typeof opts.beforeSend).toBe("function");
    expect(opts).not.toHaveProperty("replaysSessionSampleRate");
  });

  it("the browser only ever uses the public DSN", async () => {
    vi.stubEnv("SENTRY_DSN", "https://private@o1.ingest.sentry.io/1");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    await import("@/instrumentation-client");
    expect(init).not.toHaveBeenCalled();
  });
});

describe("Sentry beforeSend", () => {
  it("strips emails, phone numbers, the user and payment fields before anything is sent", async () => {
    const { beforeSend } = await import("@/lib/sentry-options");
    const out = beforeSend({
      type: undefined,
      user: { id: "u1", email: "ada@example.com", ip_address: "1.2.3.4" },
      message: "failed for ada@example.com / +2348031234567",
      request: { url: "https://procureai.com.ng/v/SecretInviteToken123?email=ada@example.com", method: "POST", headers: { cookie: "x" }, data: { accountNumber: "0123456789" } },
      exception: { values: [{ type: "Error", value: "bad number 08031234567 for ada@example.com" }] },
      extra: { email: "ada@example.com", accountNumber: "0123456789", payInReference: "PA-1", amountKobo: 500000, where: "route:orders", note: "call 08031234567" },
      tags: { phone: "08031234567", where: "route" },
      breadcrumbs: [{ message: "sent to ada@example.com", data: { token: "t", url: "/ok" } }],
    } as never);
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/ada@example|2348031234567|08031234567|0123456789|SecretInviteToken|1\.2\.3\.4|"cookie"/);
    expect(out).not.toHaveProperty("user");
    expect(out?.request).toEqual({ url: "https://procureai.com.ng/v/[link]", method: "POST" });
    expect(out?.extra).toMatchObject({ email: "[removed]", accountNumber: "[removed]", payInReference: "[removed]", amountKobo: "[removed]", where: "route:orders" });
  });
});
