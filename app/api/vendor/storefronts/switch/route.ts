import { z } from "zod";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { route } from "@/lib/http/route";
import { requireAccount } from "@/lib/http/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  contactId: z.string().trim().min(1, "Choose a business to switch to"),
});

/** POST /api/vendor/storefronts/switch — switches which owned business storefront `/vendor` manages. */
export const POST = route<z.output<typeof Body>>(
  { name: "vendor.storefronts.switch", input: Body },
  async ({ input, req }) => {
    const account = await requireAccount(req);
    const contact = await db().vendorContact.findFirst({
      where: {
        id: input.contactId,
        OR: [{ ownerAccountId: account.id }, ...(account.vendorContactId ? [{ id: account.vendorContactId }] : [])],
      },
      select: { id: true },
    });
    if (!contact) throw new DomainError("not_found", "That business doesn't belong to this account.", 404);
    await db().account.update({ where: { id: account.id }, data: { vendorContactId: contact.id } });
    return { body: { ok: true, contactId: contact.id } };
  },
);
