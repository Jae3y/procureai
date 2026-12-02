import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LegalPage } from "@/components/legal-page";
import { pageAccount } from "@/lib/http/page-auth";
import { TERMS } from "@/lib/legal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMetadata({
  path: "/terms",
  title: "Terms of use · ProcureAI",
  description: "The terms for using ProcureAI as a buyer or a vendor: your account, the marketplace, fees, who moves the money, and how to reach us.",
});

export default async function Page() {
  return <LegalPage title="Terms of use" sections={TERMS} signedIn={Boolean(await pageAccount())} />;
}
