import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { resetEnvCache } from "@/lib/env";
import {
  cleanSupplierName,
  detectNigerianCity,
  discoverWebSuppliers,
  extractNairaPricesKobo,
  extractNigerianPhones,
} from "@/lib/sourcing/discover";
import { isSafePublicUrl, isTinyFishConfigured, tinyAgentExtract, tinyFetch, tinySearch } from "@/lib/sourcing/tinyfish";

function resetTinyFishEnv() {
  process.env.TINYFISH_API_KEY = "";
  process.env.TINYFISH_SEARCH_URL = "https://api.search.tinyfish.ai";
  process.env.TINYFISH_FETCH_URL = "https://api.fetch.tinyfish.ai";
  process.env.TINYFISH_AGENT_URL = "https://agent.tinyfish.ai/v1/automation/run-sse";
  resetEnvCache();
  vi.restoreAllMocks();
}

beforeEach(resetTinyFishEnv);
afterEach(resetTinyFishEnv);

describe("TinyFish client & SSRF guard", () => {
  it("stays disabled cleanly when TINYFISH_API_KEY is unset", async () => {
    expect(isTinyFishConfigured()).toBe(false);
    expect(await tinySearch("cement lagos")).toEqual([]);
    expect(await tinyFetch(["https://jiji.ng/item-1"])).toEqual([]);
    const agent = await tinyAgentExtract("https://jiji.ng/item-1", "extract phone");
    expect(agent).toMatchObject({ ok: false, result: null });
  });

  it("blocks private, loopback, metadata and non-HTTP URLs", () => {
    expect(isSafePublicUrl("https://jiji.ng/calabar/office-supplies")).toBe(true);
    expect(isSafePublicUrl("http://localhost:3000/api/health")).toBe(false);
    expect(isSafePublicUrl("http://127.0.0.1/admin")).toBe(false);
    expect(isSafePublicUrl("http://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isSafePublicUrl("http://10.0.0.1/internal")).toBe(false);
    expect(isSafePublicUrl("http://192.168.1.5/")).toBe(false);
    expect(isSafePublicUrl("file:///etc/passwd")).toBe(false);
  });

  it("calls TinySearch, TinyFetch and TinyAgent with X-API-Key and parses responses", async () => {
    process.env.TINYFISH_API_KEY = "tf_test_key_1234567890";
    resetEnvCache();

    const searchFetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(String(url)).toContain("api.search.tinyfish.ai");
      expect((init?.headers as Record<string, string>)["X-API-Key"]).toBe("tf_test_key_1234567890");
      return new Response(
        JSON.stringify({
          results: [
            { position: 1, title: "Lagos Print Hub | Bulk T-shirts", url: "https://businesslist.com.ng/lagos-print", snippet: "Call 0803 123 4567", site_name: "businesslist.com.ng" },
            { position: 2, title: "Private host", url: "http://127.0.0.1/secret", snippet: "ignored" },
          ],
        }),
        { status: 200 },
      );
    });
    const hits = await tinySearch("branded t-shirts Lagos", { fetchImpl: searchFetch as unknown as typeof fetch });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ url: "https://businesslist.com.ng/lagos-print", siteName: "businesslist.com.ng" });

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { urls: string[]; format: string };
      expect(body.urls).toEqual(["https://businesslist.com.ng/lagos-print"]);
      expect(body.format).toBe("markdown");
      return new Response(
        JSON.stringify({
          results: [{ url: "https://businesslist.com.ng/lagos-print", title: "Lagos Print Hub", description: "Wholesale", text: "WhatsApp +234 803 123 4567, ₦4,200 each", links: [] }],
          errors: [],
        }),
        { status: 200 },
      );
    });
    const pages = await tinyFetch(["https://businesslist.com.ng/lagos-print", "http://169.254.169.254/"], { fetchImpl: fetchMock as unknown as typeof fetch });
    expect(pages).toHaveLength(1);
    expect(pages[0]?.text).toContain("₦4,200");

    const sseBody = [
      'data: {"type":"STARTED","runId":"r1"}',
      'data: {"type":"PROGRESS","message":"Opening page"}',
      'data: {"type":"COMPLETE","resultJson":{"businessName":"Calabar Paper Depot","phone":"0809 555 0199","city":"Calabar"}}',
    ].join("\n\n");
    const agentMock = vi.fn(async () => new Response(sseBody, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    const outcome = await tinyAgentExtract("https://jiji.ng/item-1", "extract supplier", { fetchImpl: agentMock as unknown as typeof fetch });
    expect(outcome).toEqual({
      ok: true,
      result: { businessName: "Calabar Paper Depot", phone: "0809 555 0199", city: "Calabar" },
    });
  });
});

describe("Nigerian supplier extraction & discovery", () => {
  it("extracts and normalises Nigerian phones, BigInt kobo prices, cities and business names", () => {
    const text = "Contact Marian Paper Supplies in Calabar on 0803-412-7781 or +234 901 222 3344. Carton is ₦28,500 or NGN 30,000, bulk deal ₦1.2m. Account 0123456789.";
    expect(extractNigerianPhones(text)).toEqual(["+234 803 412 7781", "+234 901 222 3344"]);
    expect(extractNairaPricesKobo(text)).toEqual([2_850_000n, 3_000_000n, 120_000_000n]);
    expect(detectNigerianCity(text)).toBe("Calabar");
    expect(cleanSupplierName("Marian Paper Supplies | Jiji.ng", "jiji.ng")).toBe("Marian Paper Supplies");
    expect(cleanSupplierName("Bua Cement Depot » Information Hood", "informationhood.com")).toBe("Bua Cement Depot");
    expect(cleanSupplierName("Home", "ifeanyiandsons.com")).toBe("ifeanyiandsons.com");
    expect(cleanSupplierName("Home | Calabar Steel Works", "calabarsteel.com")).toBe("Calabar Steel Works");
  });

  it("ranks phone-bearing suppliers first, computes BigInt kobo market range, and falls back to TinyAgent when requested", async () => {
    const search = vi.fn(async () => [
      { position: 1, title: "Wikipedia - Paper", url: "https://en.wikipedia.org/wiki/Paper", snippet: "History of paper", siteName: "wikipedia.org" },
      { position: 2, title: "Alpha Office Depot | BusinessList", url: "https://businesslist.com.ng/alpha", snippet: "Paper in Lagos ₦30,000", siteName: "businesslist.com.ng" },
      { position: 3, title: "Beta Paper Mart - Jiji", url: "https://jiji.ng/calabar/beta-paper", snippet: "Call 0803 111 2233, ₦26,000", siteName: "jiji.ng" },
    ]);
    const fetchPages = vi.fn(async () => [
      { url: "https://businesslist.com.ng/alpha", title: "Alpha Office Depot | BusinessList", description: "Wholesale", text: "A4 paper in Lagos at ₦30,000 per carton.", links: [] },
      { url: "https://jiji.ng/calabar/beta-paper", title: "Beta Paper Mart - Jiji", description: "Calabar", text: "WhatsApp 0803 111 2233. Price ₦26,000 per carton in Calabar.", links: [] },
    ]);

    const res = await discoverWebSuppliers({ item: "A4 copy paper", city: "Calabar" }, { configured: () => true, search, fetchPages });
    expect(res.configured).toBe(true);
    expect(res.searchedUrls).toBe(2); // Wikipedia skipped
    expect(res.candidates[0]).toMatchObject({
      businessName: "Beta Paper Mart",
      phone: "+234 803 111 2233",
      city: "Calabar",
      listedPriceKobo: 2_600_000n,
      listedPriceFormatted: "₦26,000",
    });
    expect(res.marketRange).toMatchObject({
      minKobo: 2_600_000n,
      maxKobo: 3_000_000n,
      minFormatted: "₦26,000",
      maxFormatted: "₦30,000",
    });

    // When no phones are found by TinyFetch and useAgent=true, TinyAgent enriches the top listing:
    const agentExtract = vi.fn(async () => ({
      ok: true,
      result: { businessName: "Alpha Office Depot Ltd", phone: "0809 888 7766", city: "Lagos" },
    }));
    const noPhoneFetch = vi.fn(async () => [
      { url: "https://businesslist.com.ng/alpha", title: "Alpha Office Depot", description: "Wholesale", text: "Click to reveal phone. ₦30,000", links: [] },
    ]);
    const noPhoneSearch = vi.fn(async () => [
      { position: 1, title: "Alpha Office Depot", url: "https://businesslist.com.ng/alpha", snippet: "Click to reveal phone", siteName: "businesslist.com.ng" },
    ]);
    const enriched = await discoverWebSuppliers(
      { item: "A4 copy paper", useAgent: true },
      { configured: () => true, search: noPhoneSearch, fetchPages: noPhoneFetch, agentExtract },
    );
    expect(agentExtract).toHaveBeenCalledTimes(1);
    expect(enriched.candidates[0]).toMatchObject({
      businessName: "Alpha Office Depot Ltd",
      phone: "+234 809 888 7766",
      extractedBy: "tinyagent",
    });
  });
});
