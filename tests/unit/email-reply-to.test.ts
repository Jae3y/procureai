import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { sendEmail } from "@/lib/notify/email";

const mail = { to: "buyer@example.com", subject: "Welcome", content: { heading: "Hi", paragraphs: ["Welcome."] } } as Parameters<typeof sendEmail>[0];

function configure(replyTo: string) {
  process.env.RESEND_API_KEY = "re_test_placeholder";
  process.env.EMAIL_REPLY_TO = replyTo;
  resetEnvCache();
}

afterEach(() => {
  process.env.RESEND_API_KEY = "";
  process.env.EMAIL_REPLY_TO = "";
  resetEnvCache();
  vi.unstubAllGlobals();
});

async function sentBody(): Promise<Record<string, unknown>> {
  const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await sendEmail(mail)).toBe(true);
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

describe("EMAIL_REPLY_TO", () => {
  it("is sent to Resend as reply_to when set", async () => {
    configure("founder@procureai.com.ng");
    expect((await sentBody()).reply_to).toBe("founder@procureai.com.ng");
  });

  it("is left out when empty, so replies go to the From address as before", async () => {
    configure("");
    expect(await sentBody()).not.toHaveProperty("reply_to");
  });
});
