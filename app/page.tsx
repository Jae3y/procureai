import type { Metadata } from "next";
import { cookies } from "next/headers";
import { hasPosts } from "@/lib/blog";
import { HomePage } from "@/components/home-page";
import { exampleRequests } from "@/lib/examples";
import { accountCookieName } from "@/lib/http/session";
import { JsonLd } from "@/components/json-ld";
import { organizationJsonLd, pageMetadata, websiteJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  path: "/",
  title: "ProcureAI · Buy from vendors you don't know, safely",
  description: "Describe what you need in one sentence and ProcureAI shortlists 3-8 vendors, puts their replies in one comparison table, and keeps a record of every naira.",
});

/** Only whether a session cookie is present (no database call): the header then says "Your account" instead of "Sign in". */
export default async function Home() {
  const signedIn = Boolean((await cookies()).get(accountCookieName())?.value);
  return (
    <>
      <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
      <HomePage signedIn={signedIn} examples={exampleRequests()} hasBlog={hasPosts()} />
    </>
  );
}
