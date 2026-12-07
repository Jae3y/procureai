import { afterEach, describe, expect, it, vi } from "vitest";
import { trackStep } from "@/lib/analytics/steps";

describe("trackStep", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("loads nothing without consent", () => {
    vi.stubGlobal("document", { cookie: "" });
    expect(() => trackStep("signup_step", { step: 1 })).not.toThrow();
    vi.stubGlobal("document", { cookie: "pai_consent=denied" });
    expect(() => trackStep("signup_step", { step: 1 })).not.toThrow();
  });
  it("is a no-op on the server", () => {
    expect(() => trackStep("seller_step", { step: 0 })).not.toThrow();
  });
});
