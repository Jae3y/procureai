import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as accountGet } from "@/app/api/account/route";
import { DELETE as deviceRevoke } from "@/app/api/account/devices/[id]/route";
import { GET as devicesGet } from "@/app/api/account/devices/route";
import { POST as notifReadOne } from "@/app/api/account/notifications/[id]/read/route";
import { GET as notifsGet } from "@/app/api/account/notifications/route";
import { POST as passwordPost } from "@/app/api/account/password/route";
import { DELETE as pushDelete, GET as pushList, POST as pushRegister } from "@/app/api/account/push-devices/route";
import { POST as twoFaConfirm } from "@/app/api/account/2fa/confirm/route";
import { POST as twoFaSetup } from "@/app/api/account/2fa/setup/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as loginVerify } from "@/app/api/auth/login/verify/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as refreshPost } from "@/app/api/auth/token/refresh/route";
import { GET as marketItemGet } from "@/app/api/market/listings/[id]/route";
import { GET as marketListGet } from "@/app/api/market/listings/route";
import { GET as ordersListGet } from "@/app/api/orders/route";
import { GET as banksGet } from "@/app/api/public/banks/route";
import { GET as requestGet } from "@/app/api/requests/[id]/route";
import { GET as requestsListGet, POST as requestsCreatePost } from "@/app/api/requests/route";
import { GET as sellerGet } from "@/app/api/sellers/[id]/route";
import { GET as vendorDashboardGet } from "@/app/api/vendor/dashboard/route";
import { GET as vendorListingsGet, POST as vendorListingsPost } from "@/app/api/vendor/listings/route";
import { POST as vendorRegisterPost } from "@/app/api/vendors/register/route";
import { currentStep, totpCode } from "@/lib/auth/totp";
import { db } from "@/lib/db";
import { resetEnvCache } from "@/lib/env";
import { notify } from "@/lib/notify/notifications";
import { flushNotificationPushes } from "@/lib/notify/push";
import { useKoraDouble } from "../helpers/kora";

useKoraDouble();

const PASSWORD = "a quiet morning in calabar";
const MOBILE_KEY = "mob_app_secret_0123456789abcdef012345";
const TINY_PNG = new Uint8Array(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"),
);

afterEach(() => {
  delete process.env.MOBILE_APP_KEY;
  resetEnvCache();
  vi.unstubAllGlobals();
});

function mobileJson(path: string, opts: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}): Request {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  return new Request(`http://localhost:3000${path}`, {
    method,
    headers: {
      ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      "user-agent": "ProcureAI-iOS/1.0 (iPhone; iOS 18.2)",
      ...opts.headers,
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
}

async function mobileSignUp(email: string, intent: "BUY" | "SELL" | "BOTH" = "BOTH") {
  process.env.MOBILE_APP_KEY = MOBILE_KEY;
  resetEnvCache();
  const res = await signupPost(
    mobileJson("/api/auth/signup", {
      headers: { "x-mobile-app-key": MOBILE_KEY },
      body: {
        firstName: "Eyo",
        lastName: "Bassey",
        email,
        password: PASSWORD,
        intent,
        acceptTerms: true,
        client: "ios",
        deviceName: "Eyo's iPhone 15",
      },
    }),
    { params: Promise.resolve({}) },
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    ok: boolean;
    tokens: { accessToken: string; refreshToken: string; sessionId: string };
    account: { id: string; email: string };
  };
  expect(body.tokens.accessToken).toMatch(/^pa_at_/);
  expect(body.tokens.refreshToken).toMatch(/^pa_rt_/);
  return body;
}

describe("Mobile Bearer auth, token rotation, 2FA loginTicket, and device revocation", () => {
  it("signs up without browser cookies, rotates refresh tokens once, lists devices, and revokes on sign-out or password change", async () => {
    const { tokens } = await mobileSignUp("eyo@example.com");

    // Wrong X-Mobile-App-Key is refused when MOBILE_APP_KEY is configured:
    const badKey = await signupPost(
      mobileJson("/api/auth/signup", {
        headers: { "x-mobile-app-key": "wrong-key" },
        body: { firstName: "Bad", lastName: "App", email: "bad@example.com", password: PASSWORD, intent: "BUY", acceptTerms: true, client: "android" },
      }),
      { params: Promise.resolve({}) },
    );
    expect(badKey.status).toBe(403);

    // Authenticated GET /api/account works purely with Authorization: Bearer (zero cookies):
    const accRes = await accountGet(mobileJson("/api/account", { token: tokens.accessToken }), { params: Promise.resolve({}) });
    expect(accRes.status).toBe(200);
    expect(await accRes.json()).toMatchObject({ email: "eyo@example.com", name: "Eyo Bassey" });

    // Refresh token rotation mints new tokens and invalidates the old refresh token against replay:
    const rotRes = await refreshPost(mobileJson("/api/auth/token/refresh", { body: { refreshToken: tokens.refreshToken } }), {
      params: Promise.resolve({}),
    });
    expect(rotRes.status).toBe(200);
    const rotated = ((await rotRes.json()) as { tokens: { accessToken: string; refreshToken: string; sessionId: string } }).tokens;
    expect(rotated.refreshToken).not.toBe(tokens.refreshToken);

    const replayRes = await refreshPost(mobileJson("/api/auth/token/refresh", { body: { refreshToken: tokens.refreshToken } }), {
      params: Promise.resolve({}),
    });
    expect(replayRes.status).toBe(401);

    // Second device logs in on Android:
    const androidLogin = await loginPost(
      mobileJson("/api/auth/login", { body: { email: "eyo@example.com", password: PASSWORD, client: "android", deviceName: "Samsung A55" } }),
      { params: Promise.resolve({}) },
    );
    expect(androidLogin.status).toBe(200);
    const androidTokens = ((await androidLogin.json()) as { tokens: { accessToken: string; sessionId: string } }).tokens;

    // GET /api/account/devices shows both devices and marks current=true on the caller's session:
    const devListRes = await devicesGet(mobileJson("/api/account/devices", { token: rotated.accessToken }), { params: Promise.resolve({}) });
    const devices = ((await devListRes.json()) as { devices: Array<{ id: string; current: boolean; deviceName: string }> }).devices;
    expect(devices).toHaveLength(2);
    expect(devices.find((d) => d.id === rotated.sessionId)?.current).toBe(true);

    // Revoking the Android device immediately invalidates its access token:
    const revRes = await deviceRevoke(mobileJson(`/api/account/devices/${androidTokens.sessionId}`, { method: "DELETE", token: rotated.accessToken }), {
      params: Promise.resolve({ id: androidTokens.sessionId }),
    });
    expect(revRes.status).toBe(200);
    expect((await accountGet(mobileJson("/api/account", { token: androidTokens.accessToken }), { params: Promise.resolve({}) })).status).toBe(401);

    // Changing password invalidates remaining Bearer tokens via sessionVersion++:
    const pwRes = await passwordPost(
      mobileJson("/api/account/password", { token: rotated.accessToken, body: { current: PASSWORD, next: "an even longer calabar passphrase" } }),
      { params: Promise.resolve({}) },
    );
    expect(pwRes.status).toBe(200);
    expect((await accountGet(mobileJson("/api/account", { token: rotated.accessToken }), { params: Promise.resolve({}) })).status).toBe(401);
  });

  it("completes 2FA sign-in on mobile using JSON loginTicket with zero cookies", async () => {
    const { tokens } = await mobileSignUp("twofa-mobile@example.com");
    const setupRes = await twoFaSetup(mobileJson("/api/account/2fa/setup", { token: tokens.accessToken, body: {} }), { params: Promise.resolve({}) });
    const secret = String(((await setupRes.json()) as { secret: string }).secret);
    const confirmRes = await twoFaConfirm(
      mobileJson("/api/account/2fa/confirm", { token: tokens.accessToken, body: { code: totpCode(secret, currentStep()) } }),
      { params: Promise.resolve({}) },
    );
    expect(confirmRes.status).toBe(200);

    // Mobile login returns loginTicket in body:
    const step1 = await loginPost(
      mobileJson("/api/auth/login", { body: { email: "twofa-mobile@example.com", password: PASSWORD, client: "ios", deviceName: "iPhone" } }),
      { params: Promise.resolve({}) },
    );
    const step1Body = (await step1.json()) as { twoFactor: boolean; loginTicket: string };
    expect(step1Body.twoFactor).toBe(true);
    expect(step1Body.loginTicket).toBeTruthy();

    // Mobile verify sends loginTicket in JSON (no Cookie header at all!) and gets Bearer tokens:
    const step2 = await loginVerify(
      mobileJson("/api/auth/login/verify", {
        body: { code: totpCode(secret, currentStep() + 1), loginTicket: step1Body.loginTicket, client: "ios", deviceName: "iPhone" },
      }),
      { params: Promise.resolve({}) },
    );
    expect(step2.status).toBe(200);
    const step2Body = (await step2.json()) as { tokens: { accessToken: string } };
    expect(step2Body.tokens.accessToken).toMatch(/^pa_at_/);

    // Mobile logout revokes the Bearer token:
    await logoutPost(mobileJson("/api/auth/logout", { token: step2Body.tokens.accessToken, body: {} }), { params: Promise.resolve({}) });
    expect((await accountGet(mobileJson("/api/account", { token: step2Body.tokens.accessToken }), { params: Promise.resolve({}) })).status).toBe(401);
  });
});

describe("Mobile JSON read/list endpoints, multipart listing upload, sync cursors, and push outbox", () => {
  it("drives seller onboarding, multipart listing upload, marketplace JSON browse, buyer request & ETag 304 sync via Bearer tokens", async () => {
    const seller = await mobileSignUp("seller-mobile@example.com", "SELL");

    // Public banks endpoint returns JSON array:
    const banksRes = await banksGet(mobileJson("/api/public/banks"), { params: Promise.resolve({}) });
    expect(banksRes.status).toBe(200);
    expect(Array.isArray(((await banksRes.json()) as { banks: unknown[] }).banks)).toBe(true);

    // Register seller business while authenticated with Bearer token:
    const regRes = await vendorRegisterPost(
      mobileJson("/api/vendors/register", {
        token: seller.tokens.accessToken,
        body: {
          businessName: "Marian Market Supplies",
          phone: "08031239876",
          sells: "Office supplies",
          city: "Calabar",
          ownerName: "MICHAEL JOHN DOE",
          bankCode: "058",
          accountNumber: "0123456789",
          email: "seller-mobile@example.com",
          consent: true,
        },
      }),
      { params: Promise.resolve({}) },
    );
    expect(regRes.status).toBe(201);

    // Upload a product listing with binary photo via multipart/form-data + Bearer token:
    const form = new FormData();
    form.set("title", "A4 Copy Paper Carton");
    form.set("description", "80gsm 5 reams per carton");
    form.set("category", "Office supplies");
    form.set("price", "28,500");
    form.set("unit", "carton");
    form.set("minOrder", "2");
    form.set("photo", new File([TINY_PNG], "paper.png", { type: "image/png" }));

    const createListingRes = await vendorListingsPost(
      new Request("http://localhost:3000/api/vendor/listings", {
        method: "POST",
        headers: { authorization: `Bearer ${seller.tokens.accessToken}` },
        body: form,
      }),
      { params: Promise.resolve({}) },
    );
    expect(createListingRes.status).toBe(201);
    const { id: listingId } = (await createListingRes.json()) as { id: string };

    // Vendor dashboard & vendor listings JSON endpoints:
    const dashRes = await vendorDashboardGet(mobileJson("/api/vendor/dashboard", { token: seller.tokens.accessToken }), {
      params: Promise.resolve({}),
    });
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as { contactId: string; profile: { businessName: string }; listings: Array<{ id: string; hasPhoto: boolean }> };
    expect(dash.profile.businessName).toBe("Marian Market Supplies");
    expect(dash.listings[0]).toMatchObject({ id: listingId, hasPhoto: true });

    const ownListingsRes = await vendorListingsGet(mobileJson("/api/vendor/listings", { token: seller.tokens.accessToken }), {
      params: Promise.resolve({}),
    });
    expect(ownListingsRes.status).toBe(200);
    expect(((await ownListingsRes.json()) as { listings: Array<{ photoUrl: string }> }).listings[0]?.photoUrl).toBe(
      `/api/market/listings/${listingId}/photo`,
    );

    // Public marketplace search, item detail & seller storefront JSON endpoints:
    const marketRes = await marketListGet(mobileJson("/api/market/listings?q=Paper"), { params: Promise.resolve({}) });
    expect(marketRes.status).toBe(200);
    expect(((await marketRes.json()) as { total: number }).total).toBe(1);

    const itemRes = await marketItemGet(mobileJson(`/api/market/listings/${listingId}`, { token: seller.tokens.accessToken }), {
      params: Promise.resolve({ id: listingId }),
    });
    expect(itemRes.status).toBe(200);
    expect(((await itemRes.json()) as { listing: { isOwnListing: boolean; priceKobo: string } }).listing).toMatchObject({
      isOwnListing: true,
      priceKobo: "2850000",
    });

    const sellerPageRes = await sellerGet(mobileJson(`/api/sellers/${dash.contactId}`), { params: Promise.resolve({ id: dash.contactId }) });
    expect(sellerPageRes.status).toBe(200);

    // Buyer creates a purchase request, lists requests/orders, and uses ETag / 304 Not Modified sync:
    const buyer = await mobileSignUp("buyer-mobile@example.com", "BUY");
    const reqCreate = await requestsCreatePost(
      mobileJson("/api/requests", {
        token: buyer.tokens.accessToken,
        body: { text: "10 cartons of A4 paper under ₦350,000 by 2027-01-20" },
      }),
      { params: Promise.resolve({}) },
    );
    expect(reqCreate.status).toBe(201);
    const { id: requestId } = (await reqCreate.json()) as { id: string };

    const reqList = await requestsListGet(mobileJson("/api/requests", { token: buyer.tokens.accessToken }), { params: Promise.resolve({}) });
    expect(reqList.status).toBe(200);
    expect(((await reqList.json()) as { total: number }).total).toBe(1);

    const ordList = await ordersListGet(mobileJson("/api/orders", { token: buyer.tokens.accessToken }), { params: Promise.resolve({}) });
    expect(ordList.status).toBe(200);
    expect(((await ordList.json()) as { total: number }).total).toBe(0);

    const firstSync = await requestGet(mobileJson(`/api/requests/${requestId}`, { token: buyer.tokens.accessToken }), {
      params: Promise.resolve({ id: requestId }),
    });
    expect(firstSync.status).toBe(200);
    const etag = firstSync.headers.get("etag");
    expect(etag).toBeTruthy();

    const cachedSync = await requestGet(
      mobileJson(`/api/requests/${requestId}`, { token: buyer.tokens.accessToken, headers: { "if-none-match": etag! } }),
      { params: Promise.resolve({ id: requestId }) },
    );
    expect(cachedSync.status).toBe(304);
    expect(await cachedSync.text()).toBe("");
  });

  it("registers push tokens, delivers transactional notifications via outbox, reads notifications, and disables dead tokens", async () => {
    const { tokens, account } = await mobileSignUp("push-buyer@example.com", "BUY");

    const regActive = await pushRegister(
      mobileJson("/api/account/push-devices", {
        token: tokens.accessToken,
        body: { provider: "expo", platform: "ios", token: "ExponentPushToken[valid_device_01]", deviceName: "iPhone 15" },
      }),
      { params: Promise.resolve({}) },
    );
    expect(regActive.status).toBe(201);

    const regStale = await pushRegister(
      mobileJson("/api/account/push-devices", {
        token: tokens.accessToken,
        body: { provider: "expo", platform: "android", token: "ExponentPushToken[dead_device_02]", deviceName: "Old Android" },
      }),
      { params: Promise.resolve({}) },
    );
    expect(regStale.status).toBe(201);

    await notify(db(), {
      accountId: account.id,
      kind: "order.HELD",
      title: "Your money is held",
      body: "Stage 1 is on its way to the vendor.",
      href: "/orders/ord_1",
    });

    const mockPushFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body)) as { to: string };
      if (parsed.to.includes("dead_device")) {
        return new Response(JSON.stringify({ data: { status: "error", details: { error: "DeviceNotRegistered" } } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { status: "ok" } }), { status: 200 });
    });

    const report = await flushNotificationPushes(20, mockPushFetch as unknown as typeof fetch);
    expect(report.sent).toBeGreaterThanOrEqual(1);
    expect(report.disabled).toBe(1);

    // Dead device was auto-disabled; only the active iPhone remains in GET /api/account/push-devices:
    const listRes = await pushList(mobileJson("/api/account/push-devices", { token: tokens.accessToken }), { params: Promise.resolve({}) });
    const listed = (await listRes.json()) as { devices: Array<{ deviceName: string }> };
    expect(listed.devices.map((d) => d.deviceName)).toEqual(["iPhone 15"]);

    // Notifications list & single mark-read endpoint:
    const notifsRes = await notifsGet(mobileJson("/api/account/notifications?unreadOnly=true", { token: tokens.accessToken }), {
      params: Promise.resolve({}),
    });
    const notifsBody = (await notifsRes.json()) as { unreadCount: number; notifications: Array<{ id: string; title: string }> };
    expect(notifsBody.unreadCount).toBeGreaterThanOrEqual(1);
    const targetNotifId = notifsBody.notifications[0]!.id;

    const readOneRes = await notifReadOne(
      mobileJson(`/api/account/notifications/${targetNotifId}/read`, { token: tokens.accessToken, body: {} }),
      { params: Promise.resolve({ id: targetNotifId }) },
    );
    expect(readOneRes.status).toBe(200);

    // Unregister remaining push token:
    const delRes = await pushDelete(
      mobileJson("/api/account/push-devices", {
        method: "DELETE",
        token: tokens.accessToken,
        body: { provider: "expo", token: "ExponentPushToken[valid_device_01]" },
      }),
      { params: Promise.resolve({}) },
    );
    expect(delRes.status).toBe(200);
    expect(((await delRes.json()) as { removed: boolean }).removed).toBe(true);
  });
});
