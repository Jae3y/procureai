import "server-only";
import { env } from "@/lib/env";
import { log } from "@/lib/log";

/**
 * Infobip messaging client (Infobip Startup Tribe program).
 * Supports transactional SMS and WhatsApp text messages once INFOBIP_API_KEY and INFOBIP_BASE_URL are set.
 */

export type InfobipSendResult = {
  sent: boolean;
  messageId: string | null;
  error?: string;
};

export function isInfobipConfigured(): boolean {
  const e = env();
  return Boolean(e.INFOBIP_API_KEY && e.INFOBIP_BASE_URL);
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.startsWith("http://") || trimmed.startsWith("https://") ? trimmed : `https://${trimmed}`;
}

export async function sendInfobipSms(input: {
  to: string;
  text: string;
  from?: string;
}): Promise<InfobipSendResult> {
  if (!isInfobipConfigured()) {
    return { sent: false, messageId: null, error: "Infobip is not configured" };
  }

  const e = env();
  const base = normalizeBaseUrl(e.INFOBIP_BASE_URL);

  try {
    const res = await fetch(`${base}/sms/2/text/advanced`, {
      method: "POST",
      headers: {
        Authorization: `App ${e.INFOBIP_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        messages: [
          {
            destinations: [{ to: input.to }],
            from: input.from ?? e.INFOBIP_SMS_SENDER,
            text: input.text,
          },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      log.warn({ status: res.status }, "infobip sms send failed");
      return { sent: false, messageId: null, error: `HTTP ${res.status}` };
    }

    const body = (await res.json()) as { messages?: Array<{ messageId?: string }> };
    return { sent: true, messageId: body.messages?.[0]?.messageId ?? null };
  } catch (err) {
    log.warn({ err }, "infobip sms send error");
    return { sent: false, messageId: null, error: err instanceof Error ? err.message : "unknown error" };
  }
}

export async function sendInfobipWhatsAppText(input: {
  to: string;
  text: string;
  from?: string;
}): Promise<InfobipSendResult> {
  const e = env();
  const sender = input.from ?? e.INFOBIP_WHATSAPP_SENDER;
  if (!isInfobipConfigured() || !sender) {
    return { sent: false, messageId: null, error: "Infobip WhatsApp is not configured" };
  }

  const base = normalizeBaseUrl(e.INFOBIP_BASE_URL);

  try {
    const res = await fetch(`${base}/whatsapp/1/message/text`, {
      method: "POST",
      headers: {
        Authorization: `App ${e.INFOBIP_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        from: sender,
        to: input.to,
        content: { text: input.text },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      log.warn({ status: res.status }, "infobip whatsapp send failed");
      return { sent: false, messageId: null, error: `HTTP ${res.status}` };
    }

    const body = (await res.json()) as { messageId?: string };
    return { sent: true, messageId: body.messageId ?? null };
  } catch (err) {
    log.warn({ err }, "infobip whatsapp send error");
    return { sent: false, messageId: null, error: err instanceof Error ? err.message : "unknown error" };
  }
}
