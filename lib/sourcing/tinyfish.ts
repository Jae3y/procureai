import { env } from "@/lib/env";
import { log } from "@/lib/log";

/**
 * TinyFish API client (TinyFish for Startups program):
 *  - TinySearch (`GET https://api.search.tinyfish.ai?query=...`)
 *  - TinyFetch (`POST https://api.fetch.tinyfish.ai`)
 *  - TinyAgent (`POST https://agent.tinyfish.ai/v1/automation/run-sse`)
 *
 * All calls authenticate via `X-API-Key`, enforce public-HTTP(S) URL safety, and fail soft so external
 * search/scraping hiccups never block a buyer's purchase or the money path.
 */

export type TinySearchResult = {
  position: number;
  title: string;
  url: string;
  snippet: string;
  siteName: string;
};

export type TinyFetchPage = {
  url: string;
  title: string;
  description: string;
  text: string;
  links: string[];
};

export type TinyAgentOutcome = {
  ok: boolean;
  result: unknown;
  error?: string;
};

export function isTinyFishConfigured(): boolean {
  try {
    return Boolean(env().TINYFISH_API_KEY.trim());
  } catch {
    return Boolean((process.env.TINYFISH_API_KEY ?? "").trim());
  }
}

function apiKey(): string {
  try {
    return env().TINYFISH_API_KEY.trim();
  } catch {
    return (process.env.TINYFISH_API_KEY ?? "").trim();
  }
}

function endpoints() {
  try {
    const e = env();
    return { search: e.TINYFISH_SEARCH_URL, fetch: e.TINYFISH_FETCH_URL, agent: e.TINYFISH_AGENT_URL };
  } catch {
    return {
      search: process.env.TINYFISH_SEARCH_URL || "https://api.search.tinyfish.ai",
      fetch: process.env.TINYFISH_FETCH_URL || "https://api.fetch.tinyfish.ai",
      agent: process.env.TINYFISH_AGENT_URL || "https://agent.tinyfish.ai/v1/automation/run-sse",
    };
  }
}

/** Rejects non-HTTP(S) URLs and local/private network hosts (SSRF defence). */
export function isSafePublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (host === "::1" || host.startsWith("[")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const parts = host.split(".").map((n) => Number.parseInt(n, 10));
    const [a = 0, b = 0] = parts;
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
  }
  return true;
}

/** Searches the web via TinySearch. Returns ranked results or [] on failure/unconfigured. */
export async function tinySearch(
  query: string,
  opts: { recencyMinutes?: number; fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<TinySearchResult[]> {
  const key = apiKey();
  const cleanQuery = query.trim();
  if (!key || !cleanQuery) return [];

  const u = new URL(endpoints().search);
  u.searchParams.set("query", cleanQuery);
  if (opts.recencyMinutes && opts.recencyMinutes > 0) {
    u.searchParams.set("recency_minutes", String(Math.floor(opts.recencyMinutes)));
  }

  try {
    const res = await (opts.fetchImpl ?? fetch)(u.toString(), {
      method: "GET",
      headers: { "X-API-Key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000),
    });
    if (!res.ok) {
      log.warn({ status: res.status, query: cleanQuery.slice(0, 80) }, "tinyfish search failed");
      return [];
    }
    const body = (await res.json()) as {
      results?: Array<{ position?: unknown; title?: unknown; url?: unknown; snippet?: unknown; site_name?: unknown }>;
    };
    const out: TinySearchResult[] = [];
    for (const [i, r] of (body.results ?? []).entries()) {
      const url = typeof r.url === "string" ? r.url.trim() : "";
      if (!url || !isSafePublicUrl(url)) continue;
      out.push({
        position: typeof r.position === "number" ? r.position : i + 1,
        title: typeof r.title === "string" ? r.title.trim() : "",
        url,
        snippet: typeof r.snippet === "string" ? r.snippet.trim() : "",
        siteName: typeof r.site_name === "string" && r.site_name.trim() ? r.site_name.trim() : new URL(url).hostname.replace(/^www\./, ""),
      });
    }
    return out;
  } catch (err) {
    log.warn({ err: String(err), query: cleanQuery.slice(0, 80) }, "tinyfish search error");
    return [];
  }
}

/** Batch-fetches up to 10 public URLs as clean Markdown via TinyFetch. */
export async function tinyFetch(
  urls: readonly string[],
  opts: {
    format?: "markdown" | "html" | "json";
    excludeSelectors?: string[];
    ttl?: number;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<TinyFetchPage[]> {
  const key = apiKey();
  const safeUrls = [...new Set(urls.filter(isSafePublicUrl))].slice(0, 10);
  if (!key || safeUrls.length === 0) return [];

  try {
    const res = await (opts.fetchImpl ?? fetch)(endpoints().fetch, {
      method: "POST",
      headers: {
        "X-API-Key": key,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        urls: safeUrls,
        format: opts.format ?? "markdown",
        exclude_selectors: opts.excludeSelectors ?? ["nav", "footer", "script", "style", "noscript"],
        ...(opts.ttl !== undefined ? { ttl: opts.ttl } : {}),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    });
    if (!res.ok) {
      log.warn({ status: res.status, count: safeUrls.length }, "tinyfish fetch failed");
      return [];
    }
    const body = (await res.json()) as {
      results?: Array<{ url?: unknown; title?: unknown; description?: unknown; text?: unknown; links?: unknown }>;
    };
    const out: TinyFetchPage[] = [];
    for (const r of body.results ?? []) {
      const url = typeof r.url === "string" ? r.url.trim() : "";
      if (!url) continue;
      out.push({
        url,
        title: typeof r.title === "string" ? r.title.trim() : "",
        description: typeof r.description === "string" ? r.description.trim() : "",
        text: typeof r.text === "string" ? r.text : "",
        links: Array.isArray(r.links) ? r.links.filter((l): l is string => typeof l === "string").slice(0, 50) : [],
      });
    }
    return out;
  } catch (err) {
    log.warn({ err: String(err), count: safeUrls.length }, "tinyfish fetch error");
    return [];
  }
}

/**
 * Runs a single TinyAgent browser automation task (`POST /v1/automation/run-sse`) and parses the SSE stream
 * until a `COMPLETE` event arrives. Bounded by `timeoutMs` so it never hangs a request.
 */
export async function tinyAgentExtract(
  url: string,
  goal: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<TinyAgentOutcome> {
  const key = apiKey();
  if (!key) return { ok: false, result: null, error: "TinyFish is not configured" };
  if (!isSafePublicUrl(url)) return { ok: false, result: null, error: "Unsafe URL" };

  try {
    const res = await (opts.fetchImpl ?? fetch)(endpoints().agent, {
      method: "POST",
      headers: {
        "X-API-Key": key,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ url, goal }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
    });
    if (!res.ok) {
      log.warn({ status: res.status, url }, "tinyfish agent request failed");
      return { ok: false, result: null, error: `HTTP ${res.status}` };
    }
    const rawText = await res.text();
    let finalResult: unknown = null;
    let completed = false;
    let failedReason: string | undefined;

    for (const rawLine of rawText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const evt = JSON.parse(payload) as {
          type?: string;
          status?: string;
          resultJson?: unknown;
          result?: unknown;
          error?: string;
          message?: string;
        };
        const kind = (evt.type ?? evt.status ?? "").toUpperCase();
        if (kind === "COMPLETE" || kind === "COMPLETED") {
          completed = true;
          finalResult = evt.resultJson ?? evt.result ?? null;
        } else if (kind === "ERROR" || kind === "FAILED") {
          failedReason = evt.error ?? evt.message ?? "TinyAgent run failed";
        }
      } catch {
        // Ignore non-JSON heartbeat/comment frames.
      }
    }

    if (completed) return { ok: true, result: finalResult };
    return { ok: false, result: null, error: failedReason ?? "TinyAgent did not complete" };
  } catch (err) {
    log.warn({ err: String(err), url }, "tinyfish agent error");
    return { ok: false, result: null, error: err instanceof Error ? err.message : "unknown error" };
  }
}
