import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LegalPage } from "@/components/legal-page";
import { pageAccount } from "@/lib/http/page-auth";
import { PRIVACY } from "@/lib/legal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy policy · ProcureAI",
  description: "What personal information ProcureAI collects, why we use it, who sees it, where it is stored, how long we keep it, and your rights.",
});

export default async function Page() {
  return <LegalPage title="Privacy policy" sections={PRIVACY} signedIn={Boolean(await pageAccount())} />;
}
