/**
 * Analytics consent. One first-party cookie, readable by the page's script and by the server:
 *   pai_consent=granted | denied   (absent = not asked yet; treated exactly like denied)
 * Everything that sets analytics cookies or talks to PostHog / Google Analytics from the browser waits for "granted".
 *
 * No imports: client components, the layout and tests all use this.
 */

export const CONSENT_COOKIE = "pai_consent";
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 180;
/** Fired on window when the visitor makes (or changes) their choice, so analytics can start or stop without a reload. */
export const CONSENT_EVENT = "pai:consent";

export type Consent = "granted" | "denied" | null;

/** Reads the choice out of a Cookie header / document.cookie string. Anything but the two known values is "not asked". */
export function parseConsent(cookieHeader: string | null | undefined): Consent {
  const m = (cookieHeader ?? "").match(/(?:^|;\s*)pai_consent=(granted|denied)(?:;|$)/);
  return (m?.[1] as Consent | undefined) ?? null;
}

export function consentCookie(choice: "granted" | "denied", secure: boolean): string {
  return `${CONSENT_COOKIE}=${choice}; Path=/; SameSite=Lax; Max-Age=${CONSENT_MAX_AGE}${secure ? "; Secure" : ""}`;
}

/** True when any analytics tool is configured, i.e. when there is something to ask consent for. */
export function analyticsConfigured(): boolean {
  return posthogKey() !== "" || (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "").trim() !== "";
}

/** The one rule for starting browser analytics: a tool is configured AND the visitor said yes. */
export function analyticsAllowed(configured: boolean, cookieHeader: string | null | undefined): boolean {
  return configured && parseConsent(cookieHeader) === "granted";
}

export const POSTHOG_DEFAULT_HOST = "https://eu.i.posthog.com"; // the EU cloud (project 366085)

/** The project key, or "" when analytics is not configured (every analytics path is then a no-op). */
export function posthogKey(): string {
  return (process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "").trim();
}

/** The ingestion host without a trailing slash; the US cloud when unset or not an https URL. */
/** The PostHog app address that matches the ingestion host (used for toolbar/links). */
export function posthogUiHost(): string {
  return posthogHost().replace("://us.i.", "://us.").replace("://eu.i.", "://eu.");
}

export function posthogHost(): string {
  const raw = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "").trim().replace(/\/+$/, "");
  try {
    if (raw && new URL(raw).protocol === "https:") return raw;
  } catch {
    // fall through to the default
  }
  return POSTHOG_DEFAULT_HOST;
}
