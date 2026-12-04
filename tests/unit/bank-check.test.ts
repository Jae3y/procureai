import { describe, expect, it } from "vitest";
import { resolveVendorBank } from "@/lib/domain/bank-check";
import { matchAccountOwner } from "@/lib/domain/matching";

describe("resolveVendorBank", () => {
  it("returns skipped cleanly when identity checks are simulated in tests", async () => {
    const res = await resolveVendorBank("058", "0123456789");
    expect(res).toEqual({
      status: "skipped",
      accountName: null,
      message: "Your account will be confirmed live before your first payout.",
    });
  });

  it("matches resolved account names against owner or business name", () => {
    expect(matchAccountOwner("ABETIANBE JACKSON SIXTUS", "Jackson Abetianbe", "Procure-AI Technologies").verdict).toBe("VERIFIED");
    expect(matchAccountOwner("CHIDERA OKEKE", "Ngozi Okafor", "Ngozi Ventures").verdict).toBe("FAILED");
  });
});
