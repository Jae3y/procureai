import { z } from "zod";
import { cleanHeardDetail, HEARD_DETAIL_MAX, HEARD_FROM } from "@/lib/attribution";
import { db } from "@/lib/db";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  intent: z.enum(["BUY", "SELL", "BOTH"], { error: "Tell us how you'll use ProcureAI" }),
  heardFrom: z.enum(HEARD_FROM).optional(),
  heardFromDetail: z.string().max(HEARD_DETAIL_MAX * 2).optional(),
});

/**
 * POST /api/account/onboarding — the two taps after "Continue with Google": what the person came to do, and (if they
 * say) how they found us. Email sign-up already asks both; Google sign-in doesn't, so without this a Google account
 * had no way to say it was a seller. How they heard is only saved if it isn't already known: first answer wins.
 */
export const POST = route<z.output<typeof Body>>(
  { name: "account.onboarding", input: Body, limits: ({ ip }) => [{ key: `onboarding:${ip}`, limit: 30, windowSeconds: 3600 }] },
  async ({ input, req }) => {
    const account = await requireAccount(req);
    await db().account.update({
      where: { id: account.id },
      data: { intent: input.intent, ...(input.heardFrom && !account.heardFrom ? { heardFrom: input.heardFrom, heardFromDetail: input.heardFrom === "OTHER" ? cleanHeardDetail(input.heardFromDetail) : null } : {}) },
    });
    return { body: { ok: true, intent: input.intent } };
  },
);
