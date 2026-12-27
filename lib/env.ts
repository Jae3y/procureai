import { databaseUrl } from "@/lib/database-url";
import { z } from "zod";

/**
 * The single, validated view of the process environment. Validated once, lazily, on first use;
 * a missing or malformed variable fails fast with every problem listed, not just the first.
 *
 * Server-only by construction: nothing here is NEXT_PUBLIC_, so Next never inlines it into a
 * client bundle, and scripts/verify-client-bundle.ts asserts no key-shaped string leaked.
 */

const bool = z
  .enum(["true", "false"])
  .transform((v) => v === "true");

const EnvSchema = z
  .object({
    KORA_SECRET_KEY: z
      .string()
      .regex(/^sk_(test|live)_[A-Za-z0-9_]+$/, "must look like sk_test_… or sk_live_…"),
    KORA_PUBLIC_KEY: z
      .string()
      .regex(/^pk_(test|live)_[A-Za-z0-9_]+$/, "must look like pk_test_… or pk_live_…"),
    KORA_BASE_URL: z.url().default("https://api.korapay.com/merchant/api/v1"),
    KORA_WEBHOOK_URL: z.url().startsWith("https://", "Kora only delivers webhooks to public HTTPS URLs"),
    /** Largest amount Kora accepts on one one-time bank-transfer account (NGN). Raise if Kora raises our live limit. */
    KORA_MAX_CHARGE_NAIRA: z.coerce.number().int().min(1_000).max(100_000_000).default(1_000_000),
    /** Largest amount Kora allows per single payout transfer (NGN). Set to 500000 for Tier 1; bigger stages split automatically. */
    /**
     * Kora's daily limits for a new account (Tier 1: collect NGN 1,000,000 a day, pay out NGN 500,000 a day). 0 = no daily
     * limit (a higher tier, or another provider). Set both to Kora's figures while on Tier 1: orders that could never fit
     * are refused up front, and a payout that doesn't fit today's allowance waits for room instead of failing at Kora.
     */
    KORA_DAILY_COLLECTION_NAIRA: z.coerce.number().int().min(0).max(100_000_000_000).default(0),
    KORA_DAILY_PAYOUT_NAIRA: z.coerce.number().int().min(0).max(100_000_000_000).default(0),
    KORA_MAX_PAYOUT_NAIRA: z.coerce.number().int().min(1_000).max(100_000_000).default(10_000_000),
    DATABASE_URL: z.string().startsWith("postgres"),
    // These defaults suit local development. Production overrides them (xKiro primary, Google Gemini backup); the
    // privacy policy in lib/legal.ts names the providers actually in use, so keep the two in step.
    AI_API_KEY: z.string().default(""),
    AI_BASE_URL: z.url().default("https://generativelanguage.googleapis.com/v1beta/openai"),
    AI_MODEL: z.string().min(1).default("gemini-3.8-flash"),
    AI_BACKUP_API_KEY: z.string().default(""),
    AI_BACKUP_BASE_URL: z.url().default("https://api.groq.com/openai/v1"),
    AI_BACKUP_MODEL: z.string().min(1).default("openai/gpt-oss-120b"),
    /** AI calls running at once per provider. 2 suits the free tiers; a paid tier can take 8 or more. */
    AI_MAX_IN_FLIGHT: z.coerce.number().int().min(1).max(32).default(2),
    /** Optional AWS credentials (for AWS Bedrock AI and S3 private photo storage). */
    AWS_REGION: z.string().default("us-east-1"),
    AWS_ACCESS_KEY_ID: z.string().default(""),
    AWS_SECRET_ACCESS_KEY: z.string().default(""),
    /** Private S3 bucket for listing and evidence photos. Preferred over Vercel Blob when set with AWS credentials. */
    AWS_S3_BUCKET: z.string().default(""),
    /** AWS Bedrock model ID (e.g. "us.amazon.nova-pro-v1:0"). Preferred primary AI when set with AWS credentials. */
    AWS_BEDROCK_MODEL: z.string().default(""),
    APP_BASE_URL: z.url(),
    RECORD_SIGNING_SECRET: z.string().min(32, "use at least 32 random characters"),
    ADMIN_TOKEN: z.string().default(""),
    DEMO_MODE: bool.default(false),
    /** The separate demo site (e.g. https://demo.procureai.com.ng). With DEMO_MODE off, /demo sends visitors there. */
    DEMO_SITE_URL: z.string().default(""),
    SIMULATE_IDENTITY: bool.default(false),
    ENABLE_CHECKOUT_REDIRECT: bool.default(false),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    CRON_SECRET: z.string().default(""),
    /** Sends account and order emails through Resend. Without it, notifications stay in-app. */
    RESEND_API_KEY: z.string().default(""),
    /** Which provider takes NEW payments. Existing payments always stay with the provider that took them. */
    PAYMENT_PROVIDER: z.enum(["kora", "paystack"]).default("kora"),
    /** Backup payment provider (Paystack). Required only when PAYMENT_PROVIDER=paystack. */
    PAYSTACK_SECRET_KEY: z.string().regex(/^sk_(test|live)_[A-Za-z0-9_]+$/, "must look like sk_test_… or sk_live_…").optional(),
    PAYSTACK_PUBLIC_KEY: z.string().regex(/^pk_(test|live)_[A-Za-z0-9_]+$/, "must look like pk_test_… or pk_live_…").optional(),
    PAYSTACK_BASE_URL: z.url().default("https://api.paystack.co"),
    PAYSTACK_MAX_CHARGE_NAIRA: z.coerce.number().int().min(1_000).max(100_000_000).default(10_000_000),
    PAYSTACK_MAX_PAYOUT_NAIRA: z.coerce.number().int().min(1_000).max(100_000_000).default(10_000_000),
    /** Refuse new passwords found in public breaches (Have I Been Pwned range API). Off only in tests. */
    PASSWORD_BREACH_CHECK: bool.default(true),
    EMAIL_FROM: z.string().min(3).default("ProcureAI <hello@procureai.com.ng>"),
    /** Where replies to ProcureAI's emails go. Leave empty until that mailbox exists. */
    EMAIL_REPLY_TO: z.string().default(""),
    /**
     * The onboarding emails (welcome at sign-up, one nudge on day 2, one tips email on day 5) for buyers and vendors.
     * Off by default; while off, the older single welcome email is sent instead. Needs RESEND_API_KEY too.
     */
    LIFECYCLE_EMAILS: bool.default(false),
    /**
     * How many live bank-account name lookups the seller sign-up form may make per day across the whole site. Each can
     * cost money (Kora bills every lookup, found or not), and the form is open to anyone, so this is the ceiling on what
     * a stranger can spend. Over the ceiling the form falls back to the check that always runs before the first payout.
     * 0 turns the sign-up lookup off.
     */
    VENDOR_BANK_LOOKUPS_PER_DAY: z.coerce.number().int().min(0).max(100_000).default(150),
    /** The owner's account email: failed payouts, disputes and deletion requests are sent there. */
    OPS_ALERT_EMAIL: z.string().default(""),
    /** "Continue with Google": the OAuth client from Google Cloud. The button is hidden until both are set. */
    GOOGLE_CLIENT_ID: z.string().default(""),
    /** Comma-separated iOS / Android Google OAuth client IDs accepted by POST /api/auth/google/token. */
    GOOGLE_MOBILE_CLIENT_IDS: z.string().default(""),
    /** Cloudflare Turnstile (free bot check on sign-up). The check is off until both are set. */
    TURNSTILE_SITE_KEY: z.string().default(""),
    TURNSTILE_SECRET_KEY: z.string().default(""),
    GOOGLE_CLIENT_SECRET: z.string().default(""),
    /** Optional native-app client key (X-Mobile-App-Key) required for mobile sign-ups when set (24+ chars). */
    MOBILE_APP_KEY: z.string().min(24, "use at least 24 random characters").optional(),
    /** Optional Expo Push API access token for native mobile push notifications. */
    EXPO_ACCESS_TOKEN: z.string().default(""),
    /** Optional Firebase Cloud Messaging HTTP v1 service-account credentials for native Android/iOS FCM tokens. */
    FCM_PROJECT_ID: z.string().default(""),
    FCM_CLIENT_EMAIL: z.string().default(""),
    FCM_PRIVATE_KEY: z.string().default(""),
    /** Optional VAPID keys for RFC 8291/8292 Web Push notifications. */
    VAPID_PUBLIC_KEY: z.string().default(""),
    VAPID_PRIVATE_KEY: z.string().default(""),
    VAPID_SUBJECT: z.string().default("mailto:hello@procureai.com.ng"),
    /** iOS Universal Links (<TEAM_ID>.<BUNDLE_ID>) and Android App Links verification metadata. */
    APPLE_APP_ID: z.string().default(""),
    ANDROID_PACKAGE_NAME: z.string().default("ng.com.procureai.app"),
    ANDROID_SHA256_CERT_FINGERPRINTS: z.string().default(""),
    /**
     * ProcureAI's fees (buyer protection fee + 2% seller fee). OFF until the payment provider's written rate card,
     * the updated terms and the lawyer's review are in. Applies to new real purchases only; demos stay free.
     */
    FEES_ENABLED: bool.default(false),
    /**
     * The day fees were switched on, as YYYY-MM-DD. Founding sellers' six fee-free months count from this day (or
     * from their sign-up if that is later). Set it at the same time as FEES_ENABLED; leave empty only while fees are off.
     */
    FEES_STARTED_AT: z.string().default("").refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Use a date like 2027-01-15"),
    /** Vercel Blob (private file storage for photos). Set automatically when a Blob store is connected to the project. */
    BLOB_READ_WRITE_TOKEN: z.string().default(""),
    /** Sentry error reports (free plan is enough). Off until set; looks like https://<key>@o123.ingest.sentry.io/456. */
    SENTRY_DSN: z.string().default(""),
    /**
     * ComplyAdvantage Mesh (ComplyLaunch) — sanctions, PEPs & adverse media screening for vendors and directors.
     * Keep raw Mesh data internal only; surface only ProcureAI's own screening decision to buyers/vendors.
     */
    COMPLYADVANTAGE_API_KEY: z.string().default(""),
    COMPLYADVANTAGE_CLIENT_ID: z.string().default(""),
    COMPLYADVANTAGE_BASE_URL: z.url().default("https://api.mesh.complyadvantage.com"),
    COMPLYADVANTAGE_CONFIGURATION_ID: z.string().default("01a2ac8f-4d81-7920-a298-aa032610d4c2"),
    COMPLYADVANTAGE_WEBHOOK_SECRET: z.string().default(""),
    /** Infobip Startup Tribe — SMS & WhatsApp notifications/OTP. Off until API key and base URL are set. */
    INFOBIP_API_KEY: z.string().default(""),
    INFOBIP_BASE_URL: z.string().default(""),
    INFOBIP_SMS_SENDER: z.string().default("ProcureAI"),
    INFOBIP_WHATSAPP_SENDER: z.string().default(""),
    /** TinyFish for Startups — live Nigerian supplier web discovery (TinySearch, TinyFetch, TinyAgent). Off until key is set. */
    TINYFISH_API_KEY: z.string().default(""),
    TINYFISH_SEARCH_URL: z.url().default("https://api.search.tinyfish.ai"),
    TINYFISH_FETCH_URL: z.url().default("https://api.fetch.tinyfish.ai"),
    TINYFISH_AGENT_URL: z.url().default("https://agent.tinyfish.ai/v1/automation/run-sse"),
    /** After the vendor marks an order delivered, the buyer has this long to report a problem before Stage 2 releases by itself. */
    /**
     * Bearer token for GET /api/internal/growth-stats (daily aggregate counts for the owner's local Growth Engine).
     * Unset = the endpoint answers 404, as if it didn't exist.
     */
    GROWTH_STATS_TOKEN: z.string().min(32, "use at least 32 random characters").optional(),
    DELIVERY_GRACE_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  })
  .superRefine((env, ctx) => {
    const secretMode = env.KORA_SECRET_KEY.startsWith("sk_test_") ? "test" : "live";
    const publicMode = env.KORA_PUBLIC_KEY.startsWith("pk_test_") ? "test" : "live";
    if (secretMode !== publicMode) {
      ctx.addIssue({
        code: "custom",
        path: ["KORA_PUBLIC_KEY"],
        message: `public key is ${publicMode} mode but secret key is ${secretMode} mode`,
      });
    }
    if (secretMode === "live" && (env.SIMULATE_IDENTITY || env.DEMO_MODE)) {
      ctx.addIssue({
        code: "custom",
        path: ["KORA_SECRET_KEY"],
        message: "a live key cannot run with SIMULATE_IDENTITY or DEMO_MODE",
      });
    }
    if (env.PAYMENT_PROVIDER === "paystack" && !env.PAYSTACK_SECRET_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["PAYSTACK_SECRET_KEY"],
        message: "required when PAYMENT_PROVIDER=paystack",
      });
    }
    if (env.PAYSTACK_SECRET_KEY?.startsWith("sk_live_") && (env.SIMULATE_IDENTITY || env.DEMO_MODE)) {
      ctx.addIssue({
        code: "custom",
        path: ["PAYSTACK_SECRET_KEY"],
        message: "a live Paystack key cannot run with SIMULATE_IDENTITY or DEMO_MODE",
      });
    }
    if (!env.DEMO_MODE && env.ADMIN_TOKEN.length < 24) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_TOKEN"],
        message: "required (24+ chars) when DEMO_MODE=false, otherwise /admin is unprotected",
      });
    } else if (env.ADMIN_TOKEN && env.ADMIN_TOKEN.length < 24) {
      ctx.addIssue({ code: "custom", path: ["ADMIN_TOKEN"], message: "use at least 24 random characters" });
    }
  });

export type Env = z.infer<typeof EnvSchema> & { koraMode: "test" | "live" };

/**
 * Admin is open to everyone only in DEMO_MODE *without* an ADMIN_TOKEN (a local demo). A shared
 * deployment sets ADMIN_TOKEN, so visitors can buy but can't reset the demo or see others' orders.
 */
export function adminOpenToAll(e: Pick<Env, "DEMO_MODE" | "ADMIN_TOKEN">): boolean {
  return e.DEMO_MODE && !e.ADMIN_TOKEN;
}

export class EnvError extends Error {
  constructor(readonly problems: string[]) {
    super(
      `Environment is not valid (${problems.length} problem${problems.length === 1 ? "" : "s"}):\n` +
        problems.map((p) => `  • ${p}`).join("\n") +
        "\nSet these in .env (see the README section \"Run it yourself\").",
    );
    this.name = "EnvError";
  }
}

/** Parses an env-like record. Exported for tests; app code uses env(). */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // Treat empty strings as "not set" so `KORA_SECRET_KEY=` reports as missing, not malformed.
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(source)) {
    if (v !== undefined && v.trim() !== "") cleaned[k] = v.trim();
  }
  const result = EnvSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => {
      const key = issue.path.join(".") || "(env)";
      const missing = issue.code === "invalid_type" && cleaned[key] === undefined;
      return missing ? `${key} is missing` : `${key}: ${issue.message}`;
    });
    throw new EnvError(problems);
  }
  return {
    ...result.data,
    koraMode: result.data.KORA_SECRET_KEY.startsWith("sk_test_") ? "test" : "live",
  };
}

let cached: Env | undefined;

export function env(): Env {
  if (!cached) cached = parseEnv({ ...process.env, DATABASE_URL: databaseUrl() });
  return cached;
}

/** Test hook: drop the cached env after a test mutates process.env. */
export function resetEnvCache(): void {
  cached = undefined;
}
