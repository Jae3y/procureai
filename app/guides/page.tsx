import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { SiteShell } from "@/components/site-shell";
import { CHECK_A_VENDOR, GUIDES } from "@/lib/guides";
import { pageAccount } from "@/lib/http/page-auth";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMetadata({
  path: "/guides",
  title: "Guides: buying from vendors you don't know · ProcureAI",
  description: "Plain-language guides on checking a vendor, avoiding scams, paying in stages, comparing quotes and buying for a group safely in Nigeria.",
});

/** The list of guides: one line each, so someone arriving with a question can find theirs. */
export default async function GuidesIndex() {
  const signedIn = Boolean(await pageAccount());
  const all = [CHECK_A_VENDOR, ...GUIDES];
  return (
    <SiteShell signedIn={signedIn}>
      <JsonLd data={breadcrumbJsonLd([{ name: "Guides", path: "/guides" }])} />
      <article className="account-narrow legal">
        <h1 className="account-title">Guides</h1>
        <p>Practical help for buying from vendors you don&apos;t know yet, written for anyone buying in Nigeria, whether or not you use ProcureAI.</p>
        {all.map((g) => (
          <section key={g.slug}>
            <h2>
              <Link href={`/guides/${g.slug}`}>{g.title}</Link>
            </h2>
            <p>{g.description}</p>
          </section>
        ))}
      </article>
    </SiteShell>
  );
}
