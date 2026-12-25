const STRICT_SSL_ALIASES = new Set(["prefer", "require", "verify-ca"]);

/**
 * pg-connection-string warns on every cold start when `sslmode` is prefer/require/verify-ca because
 * it already treats them as `verify-full` today and will change in pg v9. Rewriting those aliases
 * explicitly to `verify-full` keeps the exact same TLS guarantee and silences the stderr warning.
 */
export function normalizeDatabaseUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.searchParams.has("uselibpqcompat")) return raw;
    const mode = parsed.searchParams.get("sslmode");
    if (!mode || !STRICT_SSL_ALIASES.has(mode.toLowerCase())) return raw;
    parsed.searchParams.set("sslmode", "verify-full");
    return parsed.toString();
  } catch {
    return raw;
  }
}

/**
 * The Postgres connection string. Neon's Vercel integration provides DATABASE_URL (pooled) and
 * DATABASE_URL_UNPOOLED (direct); the direct one is preferred because LISTEN/NOTIFY and migrations
 * need a real session. Anywhere else, DATABASE_URL is used as is.
 */
export function databaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  return raw ? normalizeDatabaseUrl(raw) : undefined;
}
