import { createECDH } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as appleAssocGet } from "@/app/.well-known/apple-app-site-association/route";
import { GET as assetLinksGet } from "@/app/.well-known/assetlinks.json/route";
import manifest from "@/app/manifest";
import { resetEnvCache } from "@/lib/env";
import { imageTypeFor, parseMultipartRequest } from "@/lib/http/multipart";
import { rateSubject } from "@/lib/http/session";
import { clientMatchesCursor } from "@/lib/http/sync";
import { deliverToPushDevice, encryptWebPushPayload } from "@/lib/notify/push";

afterEach(() => {
  delete process.env.MOBILE_APP_KEY;
  delete process.env.APPLE_APP_ID;
  delete process.env.ANDROID_PACKAGE_NAME;
  delete process.env.ANDROID_SHA256_CERT_FINGERPRINTS;
  resetEnvCache();
  vi.unstubAllGlobals();
});

describe("Multipart binary upload parsing & CGNAT rate subjects", () => {
  it("parses binary image uploads with mobile image/jpg normalization and deterministic idempotency fingerprints", async () => {
    expect(imageTypeFor("image/jpg", "photo.jpg")).toBe("image/jpeg");
    expect(imageTypeFor("application/octet-stream", "receipt.webp")).toBe("image/webp");

    const form = new FormData();
    form.set("note", "Delivered at Marian Market");
    form.set("removePhoto", "false");
    form.set("photo", new File([new Uint8Array([137, 80, 78, 71])], "proof.jpg", { type: "image/jpg" }));

    const req = new Request("https://api.test/api/orders/1/evidence", { method: "POST", body: form });
    const parsed = await parseMultipartRequest(req, {
      maxBodyBytes: 1_000_000,
      fileFields: ["photo"],
      booleanFields: ["removePhoto"],
    });
    expect(parsed.fields.note).toBe("Delivered at Marian Market");
    expect(parsed.fields.removePhoto).toBe(false);
    expect(parsed.fields.photo).toMatchObject({ type: "image/jpeg", filename: "proof.jpg" });
    expect(parsed.rawFingerprint).toContain("photo=f:image/jpeg:4:");
  });

  it("isolates attested mobile installations sharing the same carrier CGNAT IP", () => {
    process.env.MOBILE_APP_KEY = "mob_key_test_0123456789abcdef0123456789";
    resetEnvCache();
    const sharedIp = "197.210.55.10";

    const phoneA = new Request("https://api.test/api/market/listings", {
      headers: { "x-mobile-app-key": process.env.MOBILE_APP_KEY, "x-client-id": "install_phone_aaaa_1111_2222" },
    });
    const phoneB = new Request("https://api.test/api/market/listings", {
      headers: { "x-mobile-app-key": process.env.MOBILE_APP_KEY, "x-client-id": "install_phone_bbbb_3333_4444" },
    });

    const subA = rateSubject(phoneA, sharedIp);
    const subB = rateSubject(phoneB, sharedIp);
    expect(subA).toMatch(/^dev:/);
    expect(subB).toMatch(/^dev:/);
    expect(subA).not.toBe(subB);
  });
});

describe("Push payload encryption and Expo ticket handling", () => {
  it("encrypts RFC 8291 aes128gcm Web Push payloads with valid binary header", () => {
    const sub = createECDH("prime256v1");
    const pubB64 = sub.generateKeys().toString("base64url");
    const authB64 = Buffer.from("0123456789abcdef", "utf8").toString("base64url");
    const packed = encryptWebPushPayload(Buffer.from(JSON.stringify({ title: "Stage 1 sent" }), "utf8"), pubB64, authB64);
    expect(packed.byteLength).toBeGreaterThan(86);
    expect(packed.readUInt32BE(16)).toBe(4096);
    expect(packed[20]).toBe(65);
  });

  it("marks Expo DeviceNotRegistered responses as dead_token and ok responses as sent", async () => {
    const baseDevice = {
      id: "pd_1",
      accountId: "acc_1",
      provider: "expo",
      platform: "android",
      token: "ExponentPushToken[abc123xyz]",
      tokenHash: "0".repeat(64),
      p256dh: null,
      authSecret: null,
      deviceName: "Pixel",
      disabledAt: null,
      lastSentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const payload = { notificationId: "n1", kind: "order.HELD", title: "Held", body: "Money held", href: "/orders/1", url: "https://procureai.com.ng/orders/1" };

    const okFetch = vi.fn(async () => new Response(JSON.stringify({ data: { status: "ok" } }), { status: 200 }));
    expect(await deliverToPushDevice(baseDevice, payload, okFetch as unknown as typeof fetch)).toBe("sent");

    const deadFetch = vi.fn(
      async () => new Response(JSON.stringify({ data: { status: "error", details: { error: "DeviceNotRegistered" } } }), { status: 200 }),
    );
    expect(await deliverToPushDevice(baseDevice, payload, deadFetch as unknown as typeof fetch)).toBe("dead_token");
  });
});

describe("PWA manifest, deep-link associations, and sync cursors", () => {
  it("exports a standalone PWA manifest focused on core ProcureAI", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.icons?.length).toBeGreaterThanOrEqual(3);
    expect(m.shortcuts?.map((s) => s.url)).toEqual(["/buy", "/market", "/account"]);
  });

  it("serves apple-app-site-association and assetlinks.json cleanly before and after app signing", async () => {
    const emptyApple = await (await appleAssocGet()).json();
    expect(emptyApple.applinks.details).toEqual([]);
    const emptyAndroid = await (await assetLinksGet()).json();
    expect(emptyAndroid).toEqual([]);

    process.env.APPLE_APP_ID = "ABCD123456.ng.com.procureai.app";
    process.env.ANDROID_PACKAGE_NAME = "ng.com.procureai.app";
    process.env.ANDROID_SHA256_CERT_FINGERPRINTS =
      "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99";
    resetEnvCache();

    const apple = await (await appleAssocGet()).json();
    expect(apple.applinks.details[0].appIDs).toEqual(["ABCD123456.ng.com.procureai.app"]);
    expect(apple.webcredentials.apps).toEqual(["ABCD123456.ng.com.procureai.app"]);

    const android = await (await assetLinksGet()).json();
    expect(android[0].target.package_name).toBe("ng.com.procureai.app");
    expect(android[0].target.sha256_cert_fingerprints).toHaveLength(1);
  });

  it("matches strong, weak and query-param sync cursors", () => {
    expect(clientMatchesCursor(new Request("https://api.test/api/orders/1", { headers: { "if-none-match": '"12:HELD"' } }), "12:HELD")).toBe(true);
    expect(clientMatchesCursor(new Request("https://api.test/api/orders/1", { headers: { "if-none-match": 'W/"12:HELD"' } }), "12:HELD")).toBe(true);
    expect(clientMatchesCursor(new Request("https://api.test/api/orders/1?since=12:HELD"), "12:HELD")).toBe(true);
    expect(clientMatchesCursor(new Request("https://api.test/api/orders/1", { headers: { "if-none-match": '"11:HELD"' } }), "12:HELD")).toBe(false);
  });
});
