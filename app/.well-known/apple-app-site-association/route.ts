import { env } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEEP_LINK_PATHS = [
  "/buy",
  "/buy/*",
  "/orders/*",
  "/market",
  "/market/*",
  "/sellers/*",
  "/v/*",
  "/r/*",
  "/verify",
  "/reset",
  "/account",
  "/vendor",
];

/**
 * GET /.well-known/apple-app-site-association — iOS Universal Links & shared web credentials.
 * Populates `appIDs` as soon as `APPLE_APP_ID` (`<TEAM_ID>.<BUNDLE_ID>`) is set in the environment.
 */
export function GET(): Response {
  let appId = "";
  try {
    appId = env().APPLE_APP_ID.trim();
  } catch {
    appId = (process.env.APPLE_APP_ID ?? "").trim();
  }

  const body = {
    applinks: {
      details: appId
        ? [
            {
              appIDs: [appId],
              components: [
                { "/": "/api/*", exclude: true },
                { "/": "/admin*", exclude: true },
                ...DEEP_LINK_PATHS.map((p) => ({ "/": p })),
              ],
            },
          ]
        : [],
    },
    ...(appId ? { webcredentials: { apps: [appId] } } : {}),
  };

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
