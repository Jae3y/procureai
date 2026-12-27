import { z } from "zod";
import { db } from "@/lib/db";
import { DomainError, NotFoundError } from "@/lib/domain/errors";
import { requestEvent } from "@/lib/domain/timeline";
import { route } from "@/lib/http/route";
import { requireBuyerOfRequest } from "@/lib/http/session";
import { discoverWebSuppliers } from "@/lib/sourcing/discover";
import { isTinyFishConfigured } from "@/lib/sourcing/tinyfish";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z
  .object({
    city: z.string().trim().max(60).optional(),
    useAgent: z.boolean().optional(),
  })
  .optional()
  .transform((v) => v ?? {});

/**
 * POST /api/requests/:id/discover — uses TinyFish (TinySearch + TinyFetch, plus optional TinyAgent) to discover
 * real Nigerian suppliers and public web price ranges for this purchase request.
 * Works on both web (cookies) and mobile (Bearer tokens). Never messages anyone automatically: the buyer reviews
 * each source link and clicks to invite any supplier into ProcureAI's verified quote & escrow flow.
 */
export const POST = route<z.output<typeof Body>, { id: string }>(
  {
    name: "requests.discover",
    input: Body,
    limits: ({ subject }) => [
      { key: `discover:${subject}`, limit: 10, windowSeconds: 600 },
      { key: `discover-day:${subject}`, limit: 40, windowSeconds: 86_400 },
    ],
  },
  async ({ params, req, input }) => {
    await requireBuyerOfRequest(req, params.id);
    const request = await db().request.findUnique({
      where: { id: params.id },
      include: { vendors: { select: { contactPhone: true } } },
    });
    if (!request) throw new NotFoundError("Request");
    if (request.isDemo) {
      throw new DomainError("demo_request", "A demo purchase uses scripted vendors. Sign in to search live Nigerian suppliers.", 409);
    }
    if (request.status !== "COLLECTING") {
      throw new DomainError("closed", "Open the request for quotes first before searching for suppliers.", 409);
    }
    if (!isTinyFishConfigured()) {
      throw new DomainError("sourcing_unavailable", "Live web supplier search is not enabled on this server yet.", 503);
    }

    const result = await discoverWebSuppliers({
      item: request.item,
      city: input.city,
      useAgent: input.useAgent,
    });

    const alreadyInvitedPhones = new Set(request.vendors.map((v) => v.contactPhone));
    const candidates = result.candidates.map((c) => ({
      ...c,
      alreadyInvited: Boolean(c.phone && alreadyInvitedPhones.has(c.phone)),
    }));
    const withPhone = candidates.filter((c) => Boolean(c.phone)).length;

    const rangeNote = result.marketRange
      ? ` · web prices ${result.marketRange.minFormatted}–${result.marketRange.maxFormatted}`
      : "";
    await requestEvent(request.id, {
      kind: "info",
      title: "Searched the web for Nigerian suppliers",
      detail: `Checked ${result.fetchedPages} pages via TinyFish · found ${candidates.length} lead${candidates.length === 1 ? "" : "s"} (${withPhone} with phone)${rangeNote}`,
    });

    return {
      body: {
        ...result,
        candidates,
      },
    };
  },
);
