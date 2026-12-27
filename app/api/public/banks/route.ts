import { route } from "@/lib/http/route";
import { log } from "@/lib/log";
import { isProviderError, payments } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/public/banks — sorted list of Nigerian banks and CBN codes for Shield and vendor payout pickers. */
export const GET = route(
  {
    name: "public.banks",
    limits: ({ ip }) => [{ key: `banks:${ip}`, limit: 60, windowSeconds: 600 }],
  },
  async () => {
    try {
      const list = await payments().banks();
      const banks = [...list.banks].sort((a, b) => a.name.localeCompare(b.name));
      return { body: { banks } };
    } catch (err) {
      if (isProviderError(err)) {
        log.warn({ err: err.message }, "public.banks: provider bank list unavailable");
        return { body: { banks: [], unavailable: true } };
      }
      throw err;
    }
  },
);
