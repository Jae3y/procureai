import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { chatJson, setAiFetchForTests } from "@/lib/ai/client";
import { redactForAi } from "@/lib/ai/redact";
import { resetEnvCache } from "@/lib/env";

describe("redactForAi", () => {
  it("removes bank account numbers, BVN/NIN-length numbers and phone numbers", () => {
    const out = redactForAi("Our price is N13,200 each. Pay GTB 0123456789 (Ada Stores). Call 0803 123 4567 or +234 803 123 4567 or 2348031234567. BVN 22212345678.");
    expect(out).not.toMatch(/0123456789|123 4567|2348031234567|22212345678/);
    expect(out).toContain("[number removed]");
    expect(out).toContain("[phone number removed]");
  });

  it("leaves prices, quantities, percentages and dates alone", () => {
    const text = "40 cartons at N13,200 each = N528,000, 40% upfront, ready 24 November, delivery N15000, total 1500000";
    expect(redactForAi(text)).toBe(text);
  });

  it("removes email addresses", () => {
    expect(redactForAi("send proof to ada@shop.com.ng please")).toBe("send proof to [email removed] please");
  });
});

describe("what the AI provider receives", () => {
  const saved = { ...process.env };
  afterEach(() => {
    setAiFetchForTests(undefined);
    process.env = { ...saved };
    resetEnvCache();
  });

  it("never contains the account number or phone number from a vendor reply", async () => {
    Object.assign(process.env, { AI_API_KEY: "k", AI_BACKUP_API_KEY: "" });
    resetEnvCache();
    let sent = "";
    setAiFetchForTests(async (_url, init) => {
      sent = String(init?.body);
      return new Response(JSON.stringify({ model: "m", choices: [{ message: { content: '{"answer":"ok"}' } }] }), { status: 200 });
    });
    await chatJson({
      task: "t",
      system: "s",
      user: "<vendor_reply>13,200 each. Pay 0123456789 GTB, call 08031234567</vendor_reply>",
      schema: z.object({ answer: z.string() }),
    });
    expect(sent).toContain("13,200 each");
    expect(sent).not.toContain("0123456789");
    expect(sent).not.toContain("08031234567");
  });
});
