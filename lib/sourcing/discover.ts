import { normalizeNigerianPhone } from "@/lib/domain/vendor-profiles";
import { decimalToKobo, formatNaira, type Kobo } from "@/lib/money";
import { isTinyFishConfigured, tinyAgentExtract, tinyFetch, tinySearch, type TinyFetchPage, type TinySearchResult } from "./tinyfish";

/**
 * Live Nigerian supplier discovery powered by TinyFish (TinySearch + TinyFetch, with optional TinyAgent deep-fetch).
 *
 * Design principles:
 *  - Never fabricates a phone number, business name or price. Every candidate carries the exact `sourceUrl` where it
 *    was found so the buyer can inspect the listing before clicking "Add & get WhatsApp link".
 *  - Every invited supplier still goes through the exact same Kora CAC / bank-account verification, ComplyAdvantage
 *    screening, and two-stage held payment flow as every registered vendor.
 *  - Money is handled strictly in BIGINT kobo (no floating-point math).
 */

export type DiscoveredSupplier = {
  businessName: string;
  phone: string | null;
  city: string | null;
  listedPriceKobo: Kobo | null;
  listedPriceFormatted: string | null;
  sourceUrl: string;
  sourceSite: string;
  snippet: string;
  extractedBy: "tinyfetch" | "tinysearch" | "tinyagent";
};

export type WebDiscoveryResult = {
  configured: boolean;
  query: string;
  searchedUrls: number;
  fetchedPages: number;
  candidates: DiscoveredSupplier[];
  marketRange: {
    minKobo: Kobo;
    maxKobo: Kobo;
    minFormatted: string;
    maxFormatted: string;
    sampleCount: number;
  } | null;
};

const SKIP_DOMAINS = new Set([
  "wikipedia.org",
  "en.wikipedia.org",
  "youtube.com",
  "youtu.be",
  "tiktok.com",
  "pinterest.com",
  "linkedin.com",
  "quora.com",
  "reddit.com",
  "medium.com",
]);

const NIGERIAN_CITIES = [
  "Lagos",
  "Abuja",
  "Calabar",
  "Port Harcourt",
  "Kano",
  "Ibadan",
  "Onitsha",
  "Aba",
  "Enugu",
  "Uyo",
  "Benin City",
  "Kaduna",
  "Warri",
  "Owerri",
  "Abeokuta",
  "Asaba",
  "Ilorin",
  "Jos",
  "Akure",
  "Ikeja",
  "Lekki",
  "Surulere",
  "Yaba",
  "Wuse",
  "Garki",
] as const;

const MIN_PRICE_KOBO = 10_000n; // ₦100
const MAX_PRICE_KOBO = 50_000_000_000n; // ₦500,000,000

/** Extracts valid, normalized Nigerian mobile numbers (`+234 XXX XXX XXXX`) from raw text. */
export function extractNigerianPhones(text: string): string[] {
  const re = /(?:\+?234[\s.-]?0?|(?<![\dA-Za-z])0)([789][01]\d[\s.-]?\d{3}[\s.-]?\d{4})(?!\d)/g;
  const found: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(re)) {
    const raw = `0${(m[1] ?? "").replace(/\D/g, "")}`;
    try {
      const normalized = normalizeNigerianPhone(raw);
      if (!seen.has(normalized)) {
        seen.add(normalized);
        found.push(normalized);
      }
    } catch {
      // Ignore malformed matches.
    }
  }
  return found;
}

/** Extracts Nigerian Naira price mentions in integer kobo (no floats). */
export function extractNairaPricesKobo(text: string): Kobo[] {
  const re = /(?:₦|\bNGN\s*|\bN(?=\s*[1-9][\d,]{2,}))\s*([1-9][\d,]*(?:\.\d{1,2})?)\s*(m|million|k|thousand)?\b/gi;
  const prices: Kobo[] = [];
  for (const m of text.matchAll(re)) {
    const digits = (m[1] ?? "").replace(/,/g, "");
    const unit = (m[2] ?? "").toLowerCase();
    try {
      let kobo = decimalToKobo(digits);
      if (unit === "m" || unit === "million") kobo *= 1_000_000n;
      else if (unit === "k" || unit === "thousand") kobo *= 1_000n;
      if (kobo >= MIN_PRICE_KOBO && kobo <= MAX_PRICE_KOBO) {
        prices.push(kobo);
      }
    } catch {
      // Skip unparseable numeric fragments.
    }
  }
  return prices;
}

/** Detects the first prominent Nigerian city/hub mentioned in text. */
export function detectNigerianCity(text: string): string | null {
  for (const city of NIGERIAN_CITIES) {
    if (new RegExp(`\\b${city.replace(/\s+/g, "\\s+")}\\b`, "i").test(text)) {
      return city;
    }
  }
  return null;
}

const GENERIC_TITLES = new Set([
  "home",
  "homepage",
  "home page",
  "welcome",
  "index",
  "menu",
  "about",
  "about us",
  "contact",
  "contact us",
  "products",
  "shop",
  "store",
  "listing",
  "listings",
  "untitled",
]);

/** Cleans a page title into a concise supplier/listing label, skipping generic words like "Home". */
export function cleanSupplierName(title: string, fallbackSite: string): string {
  const segments = title
    .split(/\s*[|–—•»›·]\s*|\s+-\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 3 && !GENERIC_TITLES.has(s.toLowerCase()));
  if (segments[0]) return segments[0].slice(0, 100);
  const whole = title.replace(/\s+/g, " ").trim();
  if (whole.length >= 3 && !GENERIC_TITLES.has(whole.toLowerCase())) return whole.slice(0, 100);
  return fallbackSite.slice(0, 100);
}

function shouldSkipUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    for (const blocked of SKIP_DOMAINS) {
      if (host === blocked || host.endsWith(`.${blocked}`)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

export type DiscoverDeps = {
  configured?: () => boolean;
  search?: typeof tinySearch;
  fetchPages?: typeof tinyFetch;
  agentExtract?: typeof tinyAgentExtract;
};

/**
 * Searches Nigerian web directories and marketplaces for real suppliers of `item` (and optional `city`),
 * batch-fetches top pages with TinyFetch to extract verified phone numbers & listed prices, and computes
 * an honest web market price range.
 */
export async function discoverWebSuppliers(
  input: { item: string; city?: string | undefined; maxResults?: number | undefined; useAgent?: boolean | undefined },
  deps: DiscoverDeps = {},
): Promise<WebDiscoveryResult> {
  const configured = (deps.configured ?? isTinyFishConfigured)();
  const item = input.item.replace(/\s+/g, " ").trim().slice(0, 120);
  const city = input.city?.replace(/\s+/g, " ").trim().slice(0, 60) || "";
  const maxResults = Math.max(1, Math.min(8, input.maxResults ?? 6));
  const query = [item, "supplier wholesale Nigeria", city, "phone OR WhatsApp"].filter(Boolean).join(" ");

  if (!configured || !item) {
    return { configured, query, searchedUrls: 0, fetchedPages: 0, candidates: [], marketRange: null };
  }

  const searchFn = deps.search ?? tinySearch;
  const fetchFn = deps.fetchPages ?? tinyFetch;
  const agentFn = deps.agentExtract ?? tinyAgentExtract;

  const secondaryQuery = [item, "Nigeria price seller", city, "jiji OR businesslist OR vconnect"].filter(Boolean).join(" ");
  const [primaryHits, secondaryHits] = await Promise.all([searchFn(query), searchFn(secondaryQuery)]);

  const seenUrls = new Set<string>();
  const hits: TinySearchResult[] = [];
  for (const r of [...primaryHits, ...secondaryHits]) {
    if (shouldSkipUrl(r.url) || seenUrls.has(r.url)) continue;
    seenUrls.add(r.url);
    hits.push(r);
    if (hits.length >= 8) break;
  }

  if (hits.length === 0) {
    return { configured: true, query, searchedUrls: 0, fetchedPages: 0, candidates: [], marketRange: null };
  }

  const fetched = await fetchFn(
    hits.slice(0, 6).map((h) => h.url),
    { format: "markdown", ttl: 3600 },
  );
  const pageByUrl = new Map<string, TinyFetchPage>();
  for (const page of fetched) pageByUrl.set(page.url, page);

  const allPrices: Kobo[] = [];
  const candidates: DiscoveredSupplier[] = [];
  const seenPhones = new Set<string>();

  for (const hit of hits) {
    const page = pageByUrl.get(hit.url);
    const combinedText = page ? `${page.title}\n${page.description}\n${page.text.slice(0, 12_000)}\n${hit.snippet}` : `${hit.title}\n${hit.snippet}`;
    const phones = extractNigerianPhones(combinedText);
    const phone = phones.find((p) => !seenPhones.has(p)) ?? null;
    if (phone) seenPhones.add(phone);

    const prices = extractNairaPricesKobo(combinedText);
    for (const p of prices.slice(0, 3)) allPrices.push(p);
    const listedPriceKobo = prices[0] ?? null;

    const detectedCity = detectNigerianCity(combinedText) ?? (city || null);
    const nameSource = page?.title || hit.title;

    candidates.push({
      businessName: cleanSupplierName(nameSource, hit.siteName),
      phone,
      city: detectedCity,
      listedPriceKobo,
      listedPriceFormatted: listedPriceKobo !== null ? formatNaira(listedPriceKobo) : null,
      sourceUrl: hit.url,
      sourceSite: hit.siteName,
      snippet: (hit.snippet || page?.description || "").slice(0, 220),
      extractedBy: page ? "tinyfetch" : "tinysearch",
    });
  }

  // Optional TinyAgent deep extraction on 1 JS-gated listing page when TinyFetch found no phone numbers yet.
  if (input.useAgent && candidates.every((c) => !c.phone) && candidates[0]) {
    const target = candidates[0];
    const agentRes = await agentFn(
      target.sourceUrl,
      `Extract the Nigerian supplier's business name, Nigerian phone or WhatsApp number, city, and listed Naira price for "${item}". Return JSON: {"businessName": string, "phone": string | null, "city": string | null, "priceNaira": number | null}. Never invent a phone number.`,
    );
    if (agentRes.ok && agentRes.result && typeof agentRes.result === "object") {
      const data = agentRes.result as Record<string, unknown>;
      const rawPhone = typeof data.phone === "string" ? extractNigerianPhones(data.phone)[0] ?? null : null;
      if (rawPhone) {
        target.phone = rawPhone;
        target.extractedBy = "tinyagent";
      }
      if (typeof data.businessName === "string" && data.businessName.trim().length >= 3) {
        target.businessName = data.businessName.trim().slice(0, 100);
      }
      if (typeof data.city === "string" && data.city.trim()) {
        target.city = data.city.trim().slice(0, 60);
      }
    }
  }

  // Prefer candidates with a verified phone number first, then those with a listed price.
  candidates.sort((a, b) => Number(Boolean(b.phone)) - Number(Boolean(a.phone)) || Number(b.listedPriceKobo !== null) - Number(a.listedPriceKobo !== null));

  let marketRange: WebDiscoveryResult["marketRange"] = null;
  if (allPrices.length > 0) {
    let minKobo = allPrices[0]!;
    let maxKobo = allPrices[0]!;
    for (const p of allPrices) {
      if (p < minKobo) minKobo = p;
      if (p > maxKobo) maxKobo = p;
    }
    marketRange = {
      minKobo,
      maxKobo,
      minFormatted: formatNaira(minKobo),
      maxFormatted: formatNaira(maxKobo),
      sampleCount: allPrices.length,
    };
  }

  return {
    configured: true,
    query,
    searchedUrls: hits.length,
    fetchedPages: fetched.length,
    candidates: candidates.slice(0, maxResults),
    marketRange,
  };
}
