import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { resetEnvCache } from "@/lib/env";
import {
  isInfobipConfigured,
  normalizePhoneForInfobip,
  sendInfobipNotification,
} from "@/lib/messaging/infobip";

const originalFetch = globalThis.fetch;

afterEach(() => {
  process.env.INFOBIP_API_KEY = "";
  process.env.INFOBIP_BASE_URL = "";
  process.env.INFOBIP_SMS_SENDER = "ProcureAI";
  process.env.INFOBIP_WHATSAPP_SENDER = "";
  resetEnvCache();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("Infobip messaging client", () => {
  it("normalizes Nigerian and international phone numbers to E.164 digits", () => {
    expect(normalizePhoneForInfobip("+234 803 412 7781")).toBe("2348034127781");
    expect(normalizePhoneForInfobip("08034127781")).toBe("2348034127781");
    expect(normalizePhoneForInfobip("2348034127781")).toBe("2348034127781");
    expect(normalizePhoneForInfobip("")).toBeNull();
    expect(normalizePhoneForInfobip("12345")).toBeNull();
  });

  it("returns safe no-op when unconfigured", async () => {
    expect(isInfobipConfigured()).toBe(false);
    const res = await sendInfobipNotification({ to: "08034127781", text: "Hello" });
    expect(res.sent).toBe(false);
  });

  it("tries WhatsApp first when configured and falls back to SMS if WhatsApp fails", async () => {
    process.env.INFOBIP_API_KEY = "test-ib-key";
    process.env.INFOBIP_BASE_URL = "https://z4l6vw.api.infobip.com";
    process.env.INFOBIP_WHATSAPP_SENDER = "447860099299";
    resetEnvCache();

    const urls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/whatsapp/1/message/text")) {
        return new Response("wa unavailable", { status: 503 });
      }
      return new Response(JSON.stringify({ messages: [{ messageId: "sms_msg_1" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const res = await sendInfobipNotification({ to: "+234 803 412 7781", text: "Order held" });
    expect(urls).toEqual([
      "https://z4l6vw.api.infobip.com/whatsapp/1/message/text",
      "https://z4l6vw.api.infobip.com/sms/2/text/advanced",
    ]);
    expect(res).toEqual({ sent: true, channel: "sms", messageId: "sms_msg_1" });
  });

  it("sends directly via WhatsApp when WhatsApp succeeds", async () => {
    process.env.INFOBIP_API_KEY = "test-ib-key";
    process.env.INFOBIP_BASE_URL = "https://z4l6vw.api.infobip.com";
    process.env.INFOBIP_WHATSAPP_SENDER = "447860099299";
    resetEnvCache();

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ messageId: "wa_msg_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const res = await sendInfobipNotification({ to: "08034127781", text: "Code: 123456" });
    expect(res).toEqual({ sent: true, channel: "whatsapp", messageId: "wa_msg_1" });
  });
});
