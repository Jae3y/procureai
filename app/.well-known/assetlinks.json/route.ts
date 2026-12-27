import { env } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /.well-known/assetlinks.json — Android App Links & Smart Lock credential sharing verification.
 * Populates statements as soon as `ANDROID_SHA256_CERT_FINGERPRINTS` (comma-separated SHA-256 hex) is configured.
 */
export function GET(): Response {
  let pkg = "ng.com.procureai.app";
  let rawFingerprints = "";
  try {
    const e = env();
    pkg = e.ANDROID_PACKAGE_NAME.trim() || pkg;
    rawFingerprints = e.ANDROID_SHA256_CERT_FINGERPRINTS;
  } catch {
    pkg = (process.env.ANDROID_PACKAGE_NAME ?? "").trim() || pkg;
    rawFingerprints = process.env.ANDROID_SHA256_CERT_FINGERPRINTS ?? "";
  }

  const fingerprints = rawFingerprints
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));

  const body = fingerprints.length
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
          target: {
            namespace: "android_app",
            package_name: pkg,
            sha256_cert_fingerprints: fingerprints,
          },
        },
      ]
    : [];

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
