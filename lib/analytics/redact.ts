/**
 * What may stay in a URL once it goes to PostHog: the site's own address and a path with links and ids blanked,
 * never the query string or the #fragment (they can carry a name, an email or a token).
 * Pure and import-free: the browser, the server and the tests share it.
 */

/** Private links (/v/<invite>, /r/<record>) and order/purchase ids are secrets in themselves. */
const PREFIXED = /^\/(v|r|orders|buy|verify|reset|unsubscribe)\/[^/]+/;
/** Anything that looks like a generated id or token: a cuid, a UUID, or a long run of letters and digits. */
const ID_SEGMENT = /^(c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9_-]{24,})$/;

export function redactPathname(path: string): string {
  const swapped = path.replace(PREFIXED, (_m, p: string) => `/${p}/[link]`);
  return swapped
    .split("/")
    .map((seg) => (ID_SEGMENT.test(seg) ? "[id]" : seg))
    .join("/");
}

/** A page URL as "https://host/clean/path", or the input blanked if it is not a URL. */
export function redactUrl(value: string): string {
  try {
    const u = new URL(value);
    return `${u.protocol}//${u.host}${redactPathname(u.pathname)}`;
  } catch {
    return "";
  }
}

const URL_PROPS = new Set(["$current_url", "$referrer", "$initial_current_url", "$initial_referrer", "$session_entry_url", "$session_entry_referrer", "$prev_pageview_url"]);
const PATH_PROPS = new Set(["$pathname", "$prev_pageview_pathname", "$session_entry_pathname"]);
/** Property names that would carry a person's details; dropped whatever they hold. */
const FORBIDDEN = /^(\$?(email|e-mail|phone|name|first_?name|last_?name|address|bank|account_?number|password|token)|\$(set|set_once))$/i;

type Bag = Record<string, unknown>;

/** Cleans one event's properties for sending. Returns a new object. */
export function sanitizeProperties(props: Bag | undefined): Bag {
  const out: Bag = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    if (FORBIDDEN.test(k)) continue;
    if (URL_PROPS.has(k) && typeof v === "string") out[k] = redactUrl(v);
    else if (PATH_PROPS.has(k) && typeof v === "string") out[k] = redactPathname(v);
    else if (typeof v === "string" && /^https?:\/\//i.test(v) && /[?#]/.test(v)) out[k] = redactUrl(v);
    else out[k] = v;
  }
  return out;
}
