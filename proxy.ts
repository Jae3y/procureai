import { type NextRequest, NextResponse } from "next/server";
import { posthogHost } from "@/lib/analytics/consent";
import { ATTRIBUTION_COOKIE, ATTRIBUTION_MAX_AGE, attributionFromLanding, encodeAttribution } from "@/lib/attribution";

/**
 * A fresh nonce on every page request, so the Content-Security-Policy can allow exactly Next's own scripts and
 * nothing injected: no 'unsafe-inline' for scripts. 'strict-dynamic' lets those trusted scripts load what they
 * need (the Cloudflare sign-up check). Styles keep 'unsafe-inline' because the pages use style attributes,
 * which nonces don't cover; a style can't run code.
 *
 * Pages must render per request for this to work; they all do (force-dynamic, or they read cookies/params).
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV !== "production";
  // PostHog (events + its assets host) and Sentry (browser error reports) may receive; nothing else is new.
  const ph = posthogHost();
  const phAssets = ph.replace("://us.i.", "://us-assets.i.").replace("://eu.i.", "://eu-assets.i.");
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ""}`,
    "frame-src https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.google-analytics.com https://*.googletagmanager.com",
    "font-src 'self' data:",
    "manifest-src 'self'",
    "worker-src 'self'",
    `connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com ${ph} ${phAssets} https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  rememberFirstTouch(request, response);
  return response;
}

/**
 * First touch wins: the cookie is written only when this browser has none yet and the landing names a source (utm_*
 * tags, or another site's link). Sign-up copies it onto the account. First-party, 30 days, no third-party code.
 */
function rememberFirstTouch(request: NextRequest, response: NextResponse): void {
  if (request.method !== "GET" || request.cookies.has(ATTRIBUTION_COOKIE)) return;
  const touch = attributionFromLanding(request.nextUrl, request.headers.get("referer"), request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  if (!touch) return;
  response.cookies.set(ATTRIBUTION_COOKIE, encodeAttribution(touch), {
    path: "/",
    maxAge: ATTRIBUTION_MAX_AGE,
    sameSite: "lax",
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
  });
}

export const config = {
  matcher: [
    {
      // Pages only: not the API, Next's static files, images, PWA files, or .well-known app association files.
      source: "/((?!api|\\.well-known|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|sw.js|opengraph-image|apple-icon|icon.svg|icon-192|icon-512).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
