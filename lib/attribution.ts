/**
 * First-touch attribution: where a visitor first came from, kept in a first-party cookie for 30 days
 * and copied onto the account when they sign up. Only the campaign tags and the referring site's host
 * are kept (never a full URL, which can carry personal data in its query string).
 *
 * No imports: proxy.ts uses this on every page request, before the app's env is validated.
 */

export const ATTRIBUTION_COOKIE = "pai_ft";
export const ATTRIBUTION_MAX_AGE = 60 * 60 * 24 * 30;

/** A short-lived, script-readable flag: "a new account was just opened by <method>", read once by the GA sign_up event. */
export const SIGNUP_EVENT_COOKIE = "pai_signup";

/**
 * The answers the sign-up form's "How did you hear about ProcureAI?" accepts. Kept here, not in the sign-up route:
 * a route file may export only its handlers and route settings, and the build rejects anything else.
 */
export const HEARD_FROM = ["FOUNDER", "SEARCH", "FRIEND", "SOCIAL", "OTHER", "WHATSAPP", "INSTAGRAM", "X", "FACEBOOK", "EVENT"] as const;

/** The short free-text note that can go with "Other". Stored for the founder to read; never sent to analytics or the growth stats. */
export const HEARD_DETAIL_MAX = 80;

/** Trimmed, whitespace collapsed, cut to HEARD_DETAIL_MAX; null when empty. */
export function cleanHeardDetail(raw: string | null | undefined): string | null {
  const v = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, HEARD_DETAIL_MAX);
  return v || null;
}

/**
 * utm_content carries the Growth Engine's post id, so a sign-up can be traced to one post; ref is a creator's referral
 * code from a `?ref=<code>` link.
 */
export type Attribution = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  ref: string | null;
  referrerHost: string | null;
};

const EMPTY: Attribution = { utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, ref: null, referrerHost: null };

/** Campaign names and post ids may run longer than a source tag; the growth stats show at most this many characters. */
export const LONG_TAG_MAX = 80;

/** Lower-cased, trimmed to `max` (default 64) characters of letters, digits and . _ - ~ + (spaces become _). Anything else is dropped. */
export function cleanTag(raw: string | null | undefined, max = 64): string | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9._~+-]/g, "").slice(0, max);
  return v || null;
}

/** A creator referral code: 3 to 24 lower-case letters, digits or dashes. Anything else is ignored, never repaired. */
export function cleanRef(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  return /^[a-z0-9-]{3,24}$/.test(v) ? v : null;
}

/** The referring site's host, without "www.", when it is another site; null for our own pages or an unreadable header. */
export function referrerHostOf(referer: string | null | undefined, ownHost: string | null | undefined): string | null {
  if (!referer) return null;
  try {
    const host = new URL(referer).hostname.toLowerCase().replace(/^www\./, "");
    const own = (ownHost ?? "").toLowerCase().split(":")[0]!.replace(/^www\./, "");
    if (!host || host === own) return null;
    return cleanTag(host);
  } catch {
    return null;
  }
}

/**
 * What this landing says about where the visitor came from, or null when it says nothing (a direct visit or an internal
 * click). utm_* tags or a creator's ref make it a tagged landing; otherwise another site's link counts.
 */
export function attributionFromLanding(url: URL, referer: string | null, ownHost: string | null): Attribution | null {
  const a: Attribution = {
    utmSource: cleanTag(url.searchParams.get("utm_source")),
    utmMedium: cleanTag(url.searchParams.get("utm_medium")),
    utmCampaign: cleanTag(url.searchParams.get("utm_campaign"), LONG_TAG_MAX),
    utmContent: cleanTag(url.searchParams.get("utm_content"), LONG_TAG_MAX),
    ref: cleanRef(url.searchParams.get("ref")),
    referrerHost: null,
  };
  if (a.utmSource || a.utmMedium || a.utmCampaign || a.utmContent || a.ref) return a;
  const host = referrerHostOf(referer, ownHost);
  return host ? { ...EMPTY, referrerHost: host } : null;
}

export function encodeAttribution(a: Attribution): string {
  const p = new URLSearchParams();
  if (a.utmSource) p.set("s", a.utmSource);
  if (a.utmMedium) p.set("m", a.utmMedium);
  if (a.utmCampaign) p.set("c", a.utmCampaign);
  if (a.utmContent) p.set("t", a.utmContent);
  if (a.ref) p.set("f", a.ref);
  if (a.referrerHost) p.set("r", a.referrerHost);
  return p.toString();
}

/** Reads the cookie value back. Every field is cleaned again: the cookie is visitor-controlled. */
export function decodeAttribution(value: string | null | undefined): Attribution {
  if (!value) return EMPTY;
  try {
    const p = new URLSearchParams(value);
    return {
      utmSource: cleanTag(p.get("s")),
      utmMedium: cleanTag(p.get("m")),
      utmCampaign: cleanTag(p.get("c"), LONG_TAG_MAX),
      utmContent: cleanTag(p.get("t"), LONG_TAG_MAX),
      ref: cleanRef(p.get("f")),
      referrerHost: cleanTag(p.get("r")),
    };
  } catch {
    return EMPTY;
  }
}

function cookieFrom(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) {
      try {
        return decodeURIComponent(v.join("="));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** The first touch saved in this browser, if any. */
export function attributionFrom(req: Request): Attribution {
  return decodeAttribution(cookieFrom(req, ATTRIBUTION_COOKIE));
}

/** Readable by the page's script (no HttpOnly) for a few minutes, so the GA sign_up event fires once on the next page. */
export function signupEventCookie(method: "email" | "google", secure: boolean): string {
  return `${SIGNUP_EVENT_COOKIE}=${method}; Path=/; SameSite=Lax; Max-Age=300${secure ? "; Secure" : ""}`;
}
