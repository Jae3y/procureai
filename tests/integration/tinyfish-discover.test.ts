import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as discoverPost } from "@/app/api/requests/[id]/discover/route";
import { POST as invitePost } from "@/app/api/requests/[id]/invite/route";
import { POST as addVendorPost } from "@/app/api/requests/[id]/vendors/route";
import { POST as requestsCreatePost } from "@/app/api/requests/route";
import { db } from "@/lib/db";
import { resetEnvCache } from "@/lib/env";
import { useKoraDouble } from "../helpers/kora";

useKoraDouble();

afterEach(() => {
  process.env.TINYFISH_API_KEY = "";
  resetEnvCache();
  vi.unstubAllGlobals();
});

async function buyerWithCollectingRequest() {
  const signup = await signupPost(
    new Request("http://localhost:3000/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        firstName: "Nkechi",
        lastName: "Eze",
        email: `buyer-${Date.now()}@example.com`,
        password: "a calm evening in calabar",
        intent: "BUY",
        acceptTerms: true,
        client: "ios",
      }),
    }),
    { params: Promise.resolve({}) },
  );
  const { tokens } = (await signup.json()) as { tokens: { accessToken: string } };
  const auth = { "content-type": "application/json", authorization: `Bearer ${tokens.accessToken}` };

  const created = await requestsCreatePost(
    new Request("http://localhost:3000/api/requests", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ text: "20 bags of cement under ₦250,000 by 2027-02-15" }),
    }),
    { params: Promise.resolve({}) },
  );
  const { id } = (await created.json()) as { id: string };

  const invited = await invitePost(
    new Request(`http://localhost:3000/api/requests/${id}/invite`, { method: "POST", headers: auth, body: "{}" }),
    { params: Promise.resolve({ id }) },
  );
  expect(invited.status).toBe(201);
  return { id, auth };
}

describe("POST /api/requests/:id/discover (TinyFish supplier discovery)", () => {
  it("returns 503 cleanly when TINYFISH_API_KEY is not set", async () => {
    process.env.TINYFISH_API_KEY = "";
    resetEnvCache();
    const { id, auth } = await buyerWithCollectingRequest();
    const res = await discoverPost(
      new Request(`http://localhost:3000/api/requests/${id}/discover`, { method: "POST", headers: auth, body: JSON.stringify({ city: "Calabar" }) }),
      { params: Promise.resolve({ id }) },
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("sourcing_unavailable");
  });

  it("discovers real suppliers via TinySearch + TinyFetch, logs a timeline event, and lets the buyer invite one with 1 tap", async () => {
    process.env.TINYFISH_API_KEY = "tf_integration_test_key_0123456789";
    resetEnvCache();
    const { id, auth } = await buyerWithCollectingRequest();

    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith("https://api.search.tinyfish.ai")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  position: 1,
                  title: "Cross River Cement Depot | BusinessList Nigeria",
                  url: "https://businesslist.com.ng/cross-river-cement",
                  snippet: "Dangote cement ₦10,500 per bag in Calabar. Call 0803 555 8899.",
                  site_name: "businesslist.com.ng",
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.startsWith("https://api.fetch.tinyfish.ai")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  url: "https://businesslist.com.ng/cross-river-cement",
                  title: "Cross River Cement Depot | BusinessList Nigeria",
                  description: "Wholesale cement distributor in Calabar",
                  text: "We supply Dangote and BUA cement in Calabar at ₦10,500 per bag. WhatsApp +234 803 555 8899.",
                  links: [],
                },
              ],
              errors: [],
            }),
            { status: 200 },
          );
        }
        return origFetch(input, init);
      }),
    );

    const res = await discoverPost(
      new Request(`http://localhost:3000/api/requests/${id}/discover`, { method: "POST", headers: auth, body: JSON.stringify({ city: "Calabar" }) }),
      { params: Promise.resolve({ id }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      candidates: Array<{ businessName: string; phone: string; listedPriceFormatted: string; alreadyInvited: boolean }>;
      marketRange: { minFormatted: string; maxFormatted: string };
    };
    expect(body.candidates[0]).toMatchObject({
      businessName: "Cross River Cement Depot",
      phone: "+234 803 555 8899",
      listedPriceFormatted: "₦10,500",
      alreadyInvited: false,
    });
    expect(body.marketRange).toMatchObject({ minFormatted: "₦10,500", maxFormatted: "₦10,500" });

    // Buyer invites the discovered supplier with 1 tap via POST /api/requests/:id/vendors:
    const inviteRes = await addVendorPost(
      new Request(`http://localhost:3000/api/requests/${id}/vendors`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ businessName: body.candidates[0]!.businessName, phone: body.candidates[0]!.phone }),
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(inviteRes.status).toBe(201);

    // A timeline event recorded the TinyFish discovery pass:
    const events = await db().requestEvent.findMany({ where: { requestId: id } });
    expect(events.some((e) => e.title === "Searched the web for Nigerian suppliers")).toBe(true);
  });
});
