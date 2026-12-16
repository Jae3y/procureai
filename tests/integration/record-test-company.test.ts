import { describe, expect, it } from "vitest";
import { buildRecordView } from "@/lib/views/record-view";
import { makeOrderFixture } from "../helpers/factories";

/**
 * Kora's test registry holds one company, so on a test key every vendor that passes comes back as that
 * company. The record names the vendor the buyer actually chose and says what it was checked against.
 */

describe("a record checked against Kora's test company", () => {
  it("names the vendor, not the test company, on the check line", async () => {
    const f = await makeOrderFixture();
    const r = await buildRecordView(f.order.id);
    expect(r.checks[0]?.text).toBe("B · Kwik Threads · Kora test company RC00000011 · Active");
  });

  it("says once, under the checks, that this is not the vendor's own registration", async () => {
    const f = await makeOrderFixture();
    const r = await buildRecordView(f.order.id);
    expect(r.checksNote).toContain("John Doe Inc");
    expect(r.checksNote).toContain("not a registration of their own");
  });
});
