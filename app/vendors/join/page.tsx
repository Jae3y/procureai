import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { redirect } from "next/navigation";
import { VendorJoin } from "@/components/vendor-join";
import { FOUNDING_VENDOR_LIMIT, foundingSpotsTaken } from "@/lib/founding";
import { pageAccount } from "@/lib/http/page-auth";
import { isProviderError, payments } from "@/lib/payments";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMetadata({
  path: "/vendors/join",
  title: "Sell on ProcureAI · Register as a vendor",
  description: "Register once to get buyers' requests and reply in your own words. Listing is free, and the first 100 vendors become Founding Vendors with a permanent badge.",
});

/** /vendors/join — a vendor registers once, or adds another business arm via ?add=1. */
export default async function VendorJoinPage({
  searchParams,
}: {
  searchParams?: Promise<{ add?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const adding = sp.add === "1";
  const [account, taken] = await Promise.all([pageAccount(), foundingSpotsTaken()]);
  if (account?.vendorContactId && !adding) redirect("/vendor");
  const addingAnother = Boolean(account?.vendorContactId && adding);
  const foundingSpotsLeft = Math.max(0, FOUNDING_VENDOR_LIMIT - taken);
  let banks: Array<{ name: string; code: string }> = [];
  let banksError: string | null = null;
  try {
    const list = await payments().banks();
    banks = [...list.banks].sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    if (!isProviderError(err)) throw err;
    log.warn({ err: err.message }, "could not load Kora's bank list for vendor registration");
    banksError = err.userMessage;
  }
  return (
    <VendorJoin
      banks={banks}
      banksError={banksError}
      signedInEmail={account?.email ?? null}
      foundingSpotsLeft={foundingSpotsLeft}
      addingAnother={addingAnother}
    />
  );
}
