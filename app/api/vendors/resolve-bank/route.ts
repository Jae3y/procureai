import { z } from "zod";
import { resolveVendorBank } from "@/lib/domain/bank-check";
import { route } from "@/lib/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  bankCode: z.string().trim().regex(/^\d{3,6}$/, "Choose your bank"),
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Account numbers are 10 digits"),
});

/** POST /api/vendors/resolve-bank — confirms a 10-digit account number at sign-up before registration submits. */
export const POST = route<z.output<typeof Body>>(
  { name: "vendors.resolve_bank", input: Body, limits: ({ ip }) => [
      { key: `vbank:${ip}`, limit: 8, windowSeconds: 600 },
      { key: `vbank-day:${ip}`, limit: 30, windowSeconds: 86_400 },
    ],
  },
  async ({ input }) => ({ body: await resolveVendorBank(input.bankCode, input.accountNumber) }),
);
