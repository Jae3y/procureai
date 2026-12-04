import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, pageMetadata, snippet } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingCard, SellerRecord, StandingBadge, TrustNote } from "@/components/market-cards";
import { SiteShell } from "@/components/site-shell";
import { publicSeller, standingOf } from "@/lib/domain/listings";
import { vendorRecord } from "@/lib/domain/vendor-record";
import { pageAccount } from "@/lib/http/page-auth";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const s = await publicSeller((await params).id);
  if (!s) return { title: "Seller · ProcureAI" };
  return pageMetadata({
    path: `/sellers/${s.id}`,
    title: `${s.businessName} · ProcureAI marketplace`,
    description: snippet(
      `${s.businessName}${s.city ? `, ${s.city}` : ""}${s.category ? ` (${s.category})` : ""}. See what they sell on ProcureAI, with prices and photos, and buy with staged payment.`,
    ),
  });
}

export default async function SellerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [account, s] = await Promise.all([pageAccount(), publicSeller(id)]);
  if (!s) notFound();
  const [standingMap, record] = await Promise.all([standingOf([s.id]), vendorRecord(s.id)]);
  const standing = standingMap.get(s.id) ?? null;
  return (
    <SiteShell signedIn={Boolean(account)}>
      <JsonLd data={breadcrumbJsonLd([{ name: "Marketplace", path: "/market" }, { name: s.businessName, path: `/sellers/${s.id}` }])} />
      <section className="mk-wrap">
        <p className="note" style={{ marginTop: 0 }}>
          <Link href="/market">Marketplace</Link>
        </p>
        <h1 className="account-title" style={{ marginBottom: 8 }}>
          {s.businessName}
        </h1>
        <p className="note" style={{ marginTop: 0 }}>
          {[s.city, s.category].filter(Boolean).join(" · ")}
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <StandingBadge standing={standing} />
          {s.foundingNumber ? <span className="founding-badge">Founding vendor #{s.foundingNumber}</span> : null}
        </div>
        <SellerRecord record={record} />
        <TrustNote />
        <div style={{ margin: "16px 0 24px", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <Link href="/buy" className="btn">
            Ask for a quote on ProcureAI
          </Link>
        </div>
        {s.listings.length === 0 ? (
          <p className="note">No products listed yet. You can still start a request and get a protected quote.</p>
        ) : (
          <ul className="mk-grid">
            {s.listings.map((l) => (
              <ListingCard key={l.id} l={l} />
            ))}
          </ul>
        )}
        <p className="note" style={{ marginTop: 32, fontSize: 14 }}>
          Sell goods or services in Nigeria? <Link href="/vendors/join">Create your own verified ProcureAI page →</Link>
        </p>
      </section>
    </SiteShell>
  );
}
