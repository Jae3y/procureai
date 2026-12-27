import { createCipheriv, createECDH, createPrivateKey, createSign, hkdfSync, randomBytes } from "node:crypto";
import { sha256Hex } from "@/lib/crypto";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { env } from "@/lib/env";
import type { PushDevice } from "@/lib/generated/prisma/client";
import { log } from "@/lib/log";

/**
 * Push notification registry and transactional outbox delivery.
 * Supports:
 *  - Expo Push (`expo`) for React Native / Expo iOS & Android apps
 *  - Firebase Cloud Messaging HTTP v1 (`fcm`) for native Android & iOS FCM tokens
 *  - RFC 8291 / 8292 Web Push (`webpush`) for installed PWAs on Android, iOS 16.4+ and desktop
 *
 * Like email notifications, `Notification` rows are written inside the business transaction (`pushedAt = null`)
 * and delivered asynchronously by `flushNotificationPushes()` in `tick()`, so push I/O never touches the money path.
 */

const PUSH_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_DEVICES_PER_ACCOUNT = 20;

export type PushProvider = "expo" | "fcm" | "apns" | "webpush";
export type PushPlatform = "ios" | "android" | "web";

export type RegisterPushInput = {
  provider: PushProvider;
  platform: PushPlatform;
  token: string;
  p256dh?: string | undefined;
  authSecret?: string | undefined;
  deviceName?: string | undefined;
};

export function fcmEnabled(): boolean {
  const e = env();
  return Boolean(e.FCM_PROJECT_ID && e.FCM_CLIENT_EMAIL && e.FCM_PRIVATE_KEY);
}

export function webPushEnabled(): boolean {
  const e = env();
  return Boolean(e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY);
}

export function pushCapabilities() {
  const e = env();
  return {
    expo: true,
    fcm: fcmEnabled(),
    webpush: webPushEnabled(),
    vapidPublicKey: webPushEnabled() ? e.VAPID_PUBLIC_KEY : null,
  };
}

export function hashPushToken(provider: PushProvider, token: string): string {
  return sha256Hex(`${provider}:${token}`);
}

export async function registerPushDevice(accountId: string, input: RegisterPushInput): Promise<PushDevice> {
  const token = input.token.trim();
  if (token.length < 8 || token.length > 2048) {
    throw new DomainError("invalid_push_token", "Push token must be between 8 and 2048 characters.", 400);
  }
  if (input.provider === "expo" && !/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token)) {
    throw new DomainError("invalid_push_token", "Expo push tokens look like ExponentPushToken[...].", 400);
  }
  if (input.provider === "webpush") {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(token);
    } catch {
      throw new DomainError("invalid_push_token", "Web Push endpoint must be a valid HTTPS URL.", 400);
    }
    if (parsedUrl.protocol !== "https:") {
      throw new DomainError("invalid_push_token", "Web Push endpoint must use HTTPS.", 400);
    }
    if (!input.p256dh?.trim() || !input.authSecret?.trim()) {
      throw new DomainError("invalid_push_keys", "Web Push subscriptions require p256dh and authSecret keys.", 400);
    }
  }

  const tokenHash = hashPushToken(input.provider, token);
  const cleanName = (input.deviceName ?? "").trim().slice(0, 120);
  const existing = await db().pushDevice.findUnique({ where: { tokenHash } });
  if (!existing) {
    const activeCount = await db().pushDevice.count({ where: { accountId, disabledAt: null } });
    if (activeCount >= MAX_DEVICES_PER_ACCOUNT) {
      const oldest = await db().pushDevice.findFirst({
        where: { accountId },
        orderBy: { updatedAt: "asc" },
        select: { id: true },
      });
      if (oldest) await db().pushDevice.delete({ where: { id: oldest.id } });
    }
  }

  return db().pushDevice.upsert({
    where: { tokenHash },
    create: {
      accountId,
      provider: input.provider,
      platform: input.platform,
      token,
      tokenHash,
      p256dh: input.provider === "webpush" ? input.p256dh!.trim() : null,
      authSecret: input.provider === "webpush" ? input.authSecret!.trim() : null,
      deviceName: cleanName,
      disabledAt: null,
    },
    update: {
      accountId,
      platform: input.platform,
      token,
      p256dh: input.provider === "webpush" ? input.p256dh!.trim() : null,
      authSecret: input.provider === "webpush" ? input.authSecret!.trim() : null,
      ...(cleanName ? { deviceName: cleanName } : {}),
      disabledAt: null,
    },
  });
}

export async function unregisterPushDevice(accountId: string, opts: { id?: string | undefined; token?: string | undefined; provider?: PushProvider | undefined }): Promise<boolean> {
  if (opts.id) {
    const { count } = await db().pushDevice.deleteMany({ where: { id: opts.id, accountId } });
    return count > 0;
  }
  if (opts.token) {
    const where = opts.provider
      ? { accountId, tokenHash: hashPushToken(opts.provider, opts.token.trim()) }
      : { accountId, token: opts.token.trim() };
    const { count } = await db().pushDevice.deleteMany({ where });
    return count > 0;
  }
  return false;
}

export async function listPushDevices(accountId: string) {
  const rows = await db().pushDevice.findMany({
    where: { accountId, disabledAt: null },
    orderBy: { updatedAt: "desc" },
    take: MAX_DEVICES_PER_ACCOUNT,
  });
  return rows.map((d) => ({
    id: d.id,
    provider: d.provider,
    platform: d.platform,
    deviceName: d.deviceName || (d.platform === "ios" ? "iPhone or iPad" : d.platform === "android" ? "Android phone" : "Browser"),
    tokenPreview: d.token.length > 20 ? `${d.token.slice(0, 12)}…${d.token.slice(-6)}` : d.token,
    lastSentAt: d.lastSentAt ? d.lastSentAt.toISOString() : null,
    createdAt: d.createdAt.toISOString(),
  }));
}

export type PushPayload = {
  notificationId: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  url: string;
};

type DeliveryOutcome = "sent" | "dead_token" | "unconfigured" | "transient_error";

// ── Expo Push ──────────────────────────────────────────────────────────────

async function sendExpoPush(device: PushDevice, payload: PushPayload, fetchImpl: typeof fetch): Promise<DeliveryOutcome> {
  const accessToken = env().EXPO_ACCESS_TOKEN;
  const res = await fetchImpl("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({
      to: device.token,
      title: payload.title,
      body: payload.body,
      sound: "default",
      data: {
        notificationId: payload.notificationId,
        kind: payload.kind,
        href: payload.href,
        url: payload.url,
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return "transient_error";
  const body = (await res.json()) as { data?: { status?: string; details?: { error?: string } } | Array<{ status?: string; details?: { error?: string } }> };
  const ticket = Array.isArray(body.data) ? body.data[0] : body.data;
  if (ticket?.status === "ok") return "sent";
  if (ticket?.details?.error === "DeviceNotRegistered") return "dead_token";
  return "transient_error";
}

// ── Firebase Cloud Messaging HTTP v1 ───────────────────────────────────────

let fcmTokenCache: { token: string; expiresAt: number } | null = null;

async function getFcmAccessToken(fetchImpl: typeof fetch): Promise<string> {
  if (fcmTokenCache && fcmTokenCache.expiresAt - 60_000 > Date.now()) {
    return fcmTokenCache.token;
  }
  const e = env();
  const nowS = Math.floor(Date.now() / 1000);
  const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64({ alg: "RS256", typ: "JWT" });
  const claims = b64({
    iss: e.FCM_CLIENT_EMAIL,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: nowS,
    exp: nowS + 3600,
  });
  const pem = e.FCM_PRIVATE_KEY.replace(/\\n/g, "\n");
  const sig = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(pem).toString("base64url");
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${sig}`,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`FCM OAuth token endpoint answered ${res.status}`);
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("FCM OAuth response had no access_token");
  fcmTokenCache = { token: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return data.access_token;
}

/** Test hook: clears cached FCM OAuth token between unit tests. */
export function resetPushCaches(): void {
  fcmTokenCache = null;
}

async function sendFcmPush(device: PushDevice, payload: PushPayload, fetchImpl: typeof fetch): Promise<DeliveryOutcome> {
  if (!fcmEnabled()) return "unconfigured";
  const e = env();
  const accessToken = await getFcmAccessToken(fetchImpl);
  const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(e.FCM_PROJECT_ID)}/messages:send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        token: device.token,
        notification: { title: payload.title, body: payload.body },
        data: {
          notificationId: payload.notificationId,
          kind: payload.kind,
          href: payload.href ?? "",
          url: payload.url,
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.ok) return "sent";
  if (res.status === 404 || res.status === 410) return "dead_token";
  if (res.status === 400) {
    const text = await res.text().catch(() => "");
    if (text.includes("UNREGISTERED") || text.includes("INVALID_ARGUMENT")) return "dead_token";
  }
  return "transient_error";
}

// ── RFC 8291 / 8292 Web Push (pure node:crypto, zero external deps) ────────

function signVapidJwt(audienceOrigin: string, subject: string, publicKeyB64: string, privateKeyB64: string): string {
  const pubRaw = Buffer.from(publicKeyB64, "base64url");
  if (pubRaw.length !== 65 || pubRaw[0] !== 0x04) throw new Error("VAPID_PUBLIC_KEY must be an uncompressed 65-byte P-256 point in base64url");
  const x = pubRaw.subarray(1, 33).toString("base64url");
  const y = pubRaw.subarray(33, 65).toString("base64url");
  const d = Buffer.from(privateKeyB64, "base64url").toString("base64url");
  const jwk = createPrivateKey({
    key: { kty: "EC", crv: "P-256", x, y, d },
    format: "jwk",
  });
  const nowS = Math.floor(Date.now() / 1000);
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ typ: "JWT", alg: "ES256" })}.${b64({ aud: audienceOrigin, exp: nowS + 12 * 3600, sub: subject })}`;
  const sig = createSign("SHA256").update(unsigned).sign({ key: jwk, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `vapid t=${unsigned}.${sig}, k=${pubRaw.toString("base64url")}`;
}

export function encryptWebPushPayload(plaintext: Buffer, subscriberPubB64: string, authSecretB64: string): Buffer {
  const uaPublic = Buffer.from(subscriberPubB64, "base64url");
  const authSecret = Buffer.from(authSecretB64, "base64url");
  const ecdh = createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = randomBytes(16);

  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12));

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const padded = Buffer.concat([plaintext, Buffer.from([0x02])]);
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);

  const rsBuf = Buffer.alloc(4);
  rsBuf.writeUInt32BE(4096, 0);
  const idLen = Buffer.from([asPublic.length]);
  return Buffer.concat([salt, rsBuf, idLen, asPublic, encrypted]);
}

async function sendWebPush(device: PushDevice, payload: PushPayload, fetchImpl: typeof fetch): Promise<DeliveryOutcome> {
  if (!webPushEnabled()) return "unconfigured";
  if (!device.p256dh || !device.authSecret) return "dead_token";
  const e = env();
  const origin = new URL(device.token).origin;
  const authHeader = signVapidJwt(origin, e.VAPID_SUBJECT, e.VAPID_PUBLIC_KEY, e.VAPID_PRIVATE_KEY);
  const body = encryptWebPushPayload(Buffer.from(JSON.stringify(payload), "utf8"), device.p256dh, device.authSecret);

  const res = await fetchImpl(device.token, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: "86400",
      Urgency: "high",
    },
    body: new Uint8Array(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status >= 200 && res.status < 300) return "sent";
  if (res.status === 404 || res.status === 410) return "dead_token";
  return "transient_error";
}

export async function deliverToPushDevice(device: PushDevice, payload: PushPayload, fetchImpl: typeof fetch = fetch): Promise<DeliveryOutcome> {
  try {
    if (device.provider === "expo") return await sendExpoPush(device, payload, fetchImpl);
    if (device.provider === "fcm") return await sendFcmPush(device, payload, fetchImpl);
    if (device.provider === "webpush") return await sendWebPush(device, payload, fetchImpl);
    return "unconfigured";
  } catch (err) {
    log.warn({ err: String(err), provider: device.provider, deviceId: device.id }, "push delivery attempt failed");
    return "transient_error";
  }
}

/**
 * Drains recent unpushed notifications for accounts that have active push devices.
 * Claims each notification row first (`pushedAt`), so two concurrent passes never push the same alert twice.
 */
export async function flushNotificationPushes(
  limit = 20,
  fetchImpl: typeof fetch = fetch,
): Promise<{ sent: number; failed: number; disabled: number }> {
  const since = new Date(Date.now() - PUSH_MAX_AGE_MS);
  const due = await db().notification.findMany({
    where: {
      pushedAt: null,
      createdAt: { gte: since },
      account: { pushDevices: { some: { disabledAt: null } } },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    include: {
      account: {
        select: {
          pushDevices: { where: { disabledAt: null } },
        },
      },
    },
  });

  let sent = 0;
  let failed = 0;
  let disabled = 0;
  const baseUrl = env().APP_BASE_URL.replace(/\/+$/, "");

  for (const n of due) {
    const devices = n.account.pushDevices;
    if (devices.length === 0) continue;
    const { count } = await db().notification.updateMany({ where: { id: n.id, pushedAt: null }, data: { pushedAt: new Date() } });
    if (count === 0) continue;

    const payload: PushPayload = {
      notificationId: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      href: n.href,
      url: n.href ? `${baseUrl}${n.href}` : baseUrl,
    };

    let deliveredAny = false;
    let transientAny = false;
    for (const d of devices) {
      const outcome = await deliverToPushDevice(d, payload, fetchImpl);
      if (outcome === "sent") {
        deliveredAny = true;
        await db().pushDevice.updateMany({ where: { id: d.id }, data: { lastSentAt: new Date() } });
      } else if (outcome === "dead_token") {
        disabled += 1;
        await db().pushDevice.updateMany({ where: { id: d.id, disabledAt: null }, data: { disabledAt: new Date() } });
      } else if (outcome === "transient_error") {
        transientAny = true;
      }
    }

    if (deliveredAny) {
      sent += 1;
    } else if (transientAny) {
      failed += 1;
      await db().notification.update({ where: { id: n.id }, data: { pushedAt: null } });
    }
  }

  return { sent, failed, disabled };
}
