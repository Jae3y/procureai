import { z } from "zod";
import { DomainError } from "@/lib/domain/errors";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";
import { listPushDevices, pushCapabilities, registerPushDevice, unregisterPushDevice } from "@/lib/notify/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RegisterBody = z.object({
  provider: z.enum(["expo", "fcm", "apns", "webpush"]),
  platform: z.enum(["ios", "android", "web"]),
  token: z.string().trim().min(8, "Send a valid push token").max(2048),
  p256dh: z.string().trim().max(256).optional(),
  authSecret: z.string().trim().max(256).optional(),
  deviceName: z.string().trim().max(120).optional(),
});

const DeleteBody = z
  .object({
    id: z.string().trim().max(60).optional(),
    token: z.string().trim().max(2048).optional(),
    provider: z.enum(["expo", "fcm", "apns", "webpush"]).optional(),
  })
  .optional();

/** GET /api/account/push-devices — lists active push destinations and server push capabilities (incl. VAPID public key). */
export const GET = route({ name: "account.push.list" }, async ({ req }) => {
  const account = await requireAccount(req);
  const devices = await listPushDevices(account.id);
  return { body: { capabilities: pushCapabilities(), devices } };
});

/** POST /api/account/push-devices — registers or refreshes a native (Expo / FCM / APNs) or Web Push device token. */
export const POST = route<z.output<typeof RegisterBody>>(
  {
    name: "account.push.register",
    input: RegisterBody,
    limits: ({ subject }) => [{ key: `push-reg:${subject}`, limit: 30, windowSeconds: 600 }],
  },
  async ({ input, req }) => {
    const account = await requireAccount(req);
    const device = await registerPushDevice(account.id, input);
    return {
      status: 201,
      body: {
        ok: true,
        device: {
          id: device.id,
          provider: device.provider,
          platform: device.platform,
          deviceName: device.deviceName,
        },
      },
    };
  },
);

/** DELETE /api/account/push-devices — unregisters a push token by id or token value (query params or JSON body). */
export const DELETE = route<z.output<typeof DeleteBody>>(
  { name: "account.push.unregister", input: DeleteBody },
  async ({ input, req }) => {
    const account = await requireAccount(req);
    const url = new URL(req.url);
    const id = input?.id ?? url.searchParams.get("id")?.trim() ?? undefined;
    const token = input?.token ?? url.searchParams.get("token")?.trim() ?? undefined;
    const providerParam = input?.provider ?? url.searchParams.get("provider")?.trim();
    const provider = providerParam && ["expo", "fcm", "apns", "webpush"].includes(providerParam)
      ? (providerParam as "expo" | "fcm" | "apns" | "webpush")
      : undefined;
    if (!id && !token) {
      throw new DomainError("invalid_input", "Specify id or token to unregister.", 400);
    }
    const removed = await unregisterPushDevice(account.id, { id, token, provider });
    return { body: { ok: true, removed } };
  },
);
