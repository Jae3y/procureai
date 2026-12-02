import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LegalPage } from "@/components/legal-page";
import { pageAccount } from "@/lib/http/page-auth";
import { REFUNDS } from "@/lib/legal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMetadata({
  path: "/refunds",
  title: "Refunds and disputes · ProcureAI",
  description: "How the money for a purchase on ProcureAI is protected, what happens if something goes wrong, and how a refund reaches you.",
});

export default async function Page() {
  return <LegalPage title="Refunds and disputes" sections={REFUNDS} signedIn={Boolean(await pageAccount())} />;
}
