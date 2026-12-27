/**
 * npm run golive:check — what still stands between this deployment, taking real money, and shipping native iOS / Android apps.
 * Reads the environment (from .env, or `vercel env pull` output passed as ENV_FILE) and prints
 * READY / NOT YET for each item. Prints no secret values, only whether each one is set.
 */
import { config } from "dotenv";
import { LEGAL_REVIEWED } from "@/lib/legal";

config({ path: process.env.ENV_FILE ?? ".env", quiet: true });
const e = process.env;

type Check = { item: string; raw: string | undefined; ok: boolean; fix: string };

const SENSITIVE = "[SENSITIVE]";
const koraLive = (e.KORA_SECRET_KEY ?? "").startsWith("sk_live_");
const paystackLive = (e.PAYSTACK_SECRET_KEY ?? "").startsWith("sk_live_");
const provider = (e.PAYMENT_PROVIDER ?? "kora").trim();
const paymentLive = provider === "paystack" ? paystackLive : koraLive;

const moneyChecks: Check[] = [
  {
    item: `Live payment key (${provider})`,
    raw: provider === "paystack" ? e.PAYSTACK_SECRET_KEY : e.KORA_SECRET_KEY,
    ok: paymentLive,
    fix: "Finish the payment provider's live KYB/KYC, then set the live secret and public key pair.",
  },
  { item: "Demo mode off", raw: e.DEMO_MODE, ok: e.DEMO_MODE === "false", fix: "Set DEMO_MODE=false (a live key refuses to run with it on)." },
  { item: "Real identity checks", raw: e.SIMULATE_IDENTITY, ok: e.SIMULATE_IDENTITY !== "true", fix: "Set SIMULATE_IDENTITY=false." },
  { item: "Admin token", raw: e.ADMIN_TOKEN, ok: (e.ADMIN_TOKEN ?? "").length >= 24, fix: "Set ADMIN_TOKEN to 24+ random characters." },
  { item: "Cron secret", raw: e.CRON_SECRET, ok: (e.CRON_SECRET ?? "").length >= 16, fix: "Set CRON_SECRET and send it from the 10-minute cron job." },
  { item: "Email sending", raw: e.RESEND_API_KEY, ok: Boolean(e.RESEND_API_KEY), fix: "Create a Resend account, verify procureai.com.ng, set RESEND_API_KEY." },
  {
    item: "Webhook on the custom domain",
    raw: e.KORA_WEBHOOK_URL,
    ok: (e.KORA_WEBHOOK_URL ?? "").startsWith("https://procureai.com.ng/"),
    fix: "Point KORA_WEBHOOK_URL and the Kora dashboard webhook at https://procureai.com.ng/api/webhooks/kora.",
  },
  {
    item: "Fees switched on",
    raw: e.FEES_ENABLED,
    ok: e.FEES_ENABLED === "true",
    fix: "After the provider's written rate card, updated terms and the lawyer's review: set FEES_ENABLED=true (new real purchases only).",
  },
  {
    item: "Error reports (Sentry)",
    raw: e.SENTRY_DSN,
    ok: /^https:\/\/[^@\s]+@[^/\s]+\/\d+$/.test(e.SENTRY_DSN ?? ""),
    fix: "Create a free Sentry project (platform: Next.js), copy its DSN and set SENTRY_DSN.",
  },
  { item: "AI key", raw: e.AI_API_KEY, ok: Boolean(e.AI_API_KEY), fix: "Set AI_API_KEY (the rules parser works without it, but reads replies less well)." },
  { item: "Legal pages reviewed", raw: undefined, ok: LEGAL_REVIEWED, fix: "Have a lawyer review /terms, /privacy and /refunds, then set LEGAL_REVIEWED in lib/legal.ts." },
];

const hasFcm = Boolean(e.FCM_PROJECT_ID && e.FCM_CLIENT_EMAIL && e.FCM_PRIVATE_KEY);
const hasWebPush = Boolean(e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY);
const hasExpoToken = Boolean(e.EXPO_ACCESS_TOKEN);

const mobileChecks: Check[] = [
  {
    item: "Mobile app client key (CGNAT & native sign-up attestation)",
    raw: e.MOBILE_APP_KEY,
    ok: (e.MOBILE_APP_KEY ?? "").length >= 24,
    fix: "Set MOBILE_APP_KEY (24+ random chars) and send it as X-Mobile-App-Key from the mobile app.",
  },
  {
    item: "Google native OAuth client IDs (iOS / Android)",
    raw: e.GOOGLE_MOBILE_CLIENT_IDS,
    ok: Boolean((e.GOOGLE_MOBILE_CLIENT_IDS ?? "").trim()),
    fix: "Create iOS and Android OAuth client IDs in Google Cloud and set GOOGLE_MOBILE_CLIENT_IDS (comma-separated).",
  },
  {
    item: "Push notifications credentials (Expo, FCM or VAPID Web Push)",
    raw: e.FCM_PRIVATE_KEY === SENSITIVE || e.VAPID_PRIVATE_KEY === SENSITIVE || e.EXPO_ACCESS_TOKEN === SENSITIVE ? SENSITIVE : undefined,
    ok: hasFcm || hasWebPush || hasExpoToken,
    fix: "Expo Push works out of the box; set EXPO_ACCESS_TOKEN (or FCM_PROJECT_ID/FCM_CLIENT_EMAIL/FCM_PRIVATE_KEY, or VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY) for authenticated push delivery.",
  },
  {
    item: "iOS Universal Links (APPLE_APP_ID)",
    raw: e.APPLE_APP_ID,
    ok: /^[A-Z0-9]{10}\..+/.test((e.APPLE_APP_ID ?? "").trim()),
    fix: "Set APPLE_APP_ID=<TEAM_ID>.<BUNDLE_ID> once enrolled in Apple Developer so /.well-known/apple-app-site-association activates.",
  },
  {
    item: "Android App Links (ANDROID_SHA256_CERT_FINGERPRINTS)",
    raw: e.ANDROID_SHA256_CERT_FINGERPRINTS,
    ok: /^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}/.test((e.ANDROID_SHA256_CERT_FINGERPRINTS ?? "").trim()),
    fix: "Set ANDROID_PACKAGE_NAME and ANDROID_SHA256_CERT_FINGERPRINTS from Play App Signing so /.well-known/assetlinks.json activates.",
  },
];

function printSection(heading: string, checks: Check[]): { missing: number; hidden: number } {
  console.log(`\n=== ${heading} ===`);
  let missing = 0;
  let hidden = 0;
  for (const c of checks) {
    if (c.raw === SENSITIVE) {
      hidden += 1;
      console.log(`HIDDEN   ${c.item}\n         → Set in Vercel as Sensitive (vercel env pull masks it as [SENSITIVE]); confirm its value in the Vercel dashboard.`);
      continue;
    }
    if (!c.ok) missing += 1;
    console.log(`${c.ok ? "READY  " : "NOT YET"}  ${c.item}${c.ok ? "" : `\n         → ${c.fix}`}`);
  }
  return { missing, hidden };
}

const money = printSection("Live Money & Legal Readiness", moneyChecks);
const mobile = printSection("Mobile App Store & Deep-Link Readiness (backend code is live; set credentials when signing apps)", mobileChecks);

if (money.missing) {
  console.log(`\n${money.missing} live-money item${money.missing === 1 ? "" : "s"} left${money.hidden ? ` (+ ${money.hidden} hidden in Vercel)` : ""}.`);
} else {
  console.log("\nLive money checks: READY.");
}
if (mobile.missing) {
  console.log(`${mobile.missing} external app-signing credential${mobile.missing === 1 ? "" : "s"} left to set before App Store / Play Store submission.`);
} else {
  console.log("Mobile store credentials: READY.");
}
process.exitCode = money.missing ? 1 : 0;
