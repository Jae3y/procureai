/**
 * npm run golive:check — what still stands between this deployment and taking real money.
 * Reads the environment (from .env, or `vercel env pull` output passed as ENV_FILE) and prints
 * READY / NOT YET for each item. Prints no secret values, only whether each one is set.
 */
import { config } from "dotenv";
import { LEGAL_REVIEWED } from "@/lib/legal";

config({ path: process.env.ENV_FILE ?? ".env", quiet: true });
const e = process.env;

type Check = { item: string; raw: string | undefined; ok: boolean; fix: string };

const SENSITIVE = "[SENSITIVE]";
const live = (e.KORA_SECRET_KEY ?? "").startsWith("sk_live_");
const checks: Check[] = [
  { item: "Kora live key", raw: e.KORA_SECRET_KEY, ok: live, fix: "Finish Kora's live KYC, then set KORA_SECRET_KEY / KORA_PUBLIC_KEY to the live pair." },
  { item: "Demo mode off", raw: e.DEMO_MODE, ok: e.DEMO_MODE === "false", fix: "Set DEMO_MODE=false (the live key refuses to run with it on)." },
  { item: "Real identity checks", raw: e.SIMULATE_IDENTITY, ok: e.SIMULATE_IDENTITY !== "true", fix: "Set SIMULATE_IDENTITY=false." },
  { item: "Admin token", raw: e.ADMIN_TOKEN, ok: (e.ADMIN_TOKEN ?? "").length >= 24, fix: "Set ADMIN_TOKEN to 24+ random characters." },
  { item: "Cron secret", raw: e.CRON_SECRET, ok: (e.CRON_SECRET ?? "").length >= 16, fix: "Set CRON_SECRET; Vercel Cron (vercel.json) sends it every minute." },
  { item: "Email sending", raw: e.RESEND_API_KEY, ok: Boolean(e.RESEND_API_KEY), fix: "Create a Resend account, verify procureai.com.ng, set RESEND_API_KEY." },
  { item: "Webhook on the custom domain", raw: e.KORA_WEBHOOK_URL, ok: (e.KORA_WEBHOOK_URL ?? "").startsWith("https://procureai.com.ng/"), fix: "Point KORA_WEBHOOK_URL and the Kora dashboard webhook at https://procureai.com.ng/api/webhooks/kora." },
  { item: "Fees switched on", raw: e.FEES_ENABLED, ok: e.FEES_ENABLED === "true", fix: "After the provider's written rate card, updated terms and the lawyer's review: set FEES_ENABLED=true (new real purchases only)." },
  { item: "Error reports (Sentry)", raw: e.SENTRY_DSN, ok: /^https:\/\/[^@\s]+@[^/\s]+\/\d+$/.test(e.SENTRY_DSN ?? ""), fix: "Create a free Sentry project (platform: Next.js), copy its DSN and set SENTRY_DSN." },
  { item: "AI key", raw: e.AI_API_KEY, ok: Boolean(e.AI_API_KEY), fix: "Set AI_API_KEY (the rules parser works without it, but reads replies less well)." },
  { item: "Legal pages reviewed", raw: undefined, ok: LEGAL_REVIEWED, fix: "Have a lawyer review /terms, /privacy and /refunds, then set LEGAL_REVIEWED in lib/legal.ts." },
];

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
if (missing) {
  console.log(`\n${missing} item${missing === 1 ? "" : "s"} left before real money${hidden ? ` (+ ${hidden} hidden in Vercel to verify in the dashboard)` : ""}.`);
} else if (hidden) {
  console.log(`\nAll visible items ready; verify the ${hidden} hidden Vercel secret${hidden === 1 ? "" : "s"} in the dashboard.`);
} else {
  console.log("\nReady for real money.");
}
process.exitCode = missing ? 1 : 0;
