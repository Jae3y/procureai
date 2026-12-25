import Link from "next/link";
import { analyticsConfigured } from "@/lib/analytics/consent";
import { hasPosts } from "@/lib/blog";
import { COMPANY_LINE } from "@/lib/legal";
import { CookieChoices } from "./consent-banner";
import { InfobipTribeBadge } from "./infobip-badge";
import { Logo } from "./ui";

/** The frame for account, vendor and legal pages: logo, a few links, and the footer with the legal pages. */
export function SiteShell({ signedIn, children }: { signedIn: boolean; children: React.ReactNode }) {
  return (
    <main id="main" className="page">
      <header className="header">
        <div className="header-in">
          <Logo />
          <nav className="site-nav" aria-label="Account">
            <Link href="/market" className="btn-text" style={{ textDecoration: "none" }}>
              Marketplace
            </Link>
            {signedIn ? (
              <Link href="/account" className="btn-text" style={{ textDecoration: "none" }}>
                Your account
              </Link>
            ) : (
              <Link href="/login" className="btn-text" style={{ textDecoration: "none" }}>
                Sign in
              </Link>
            )}
            <Link href="/buy" className="btn btn-sm">
              Start a purchase
            </Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className="site-foot">
        <span style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <span>ProcureAI · {COMPANY_LINE}</span>
          <InfobipTribeBadge />
        </span>
        <span style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
          <Link href="/help">Help</Link>
          <Link href="/guides">Guides</Link>
          {hasPosts() ? <Link href="/blog">Blog</Link> : null}
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/refunds">Refunds and disputes</Link>
          <CookieChoices enabled={analyticsConfigured()} />
        </span>
      </footer>
    </main>
  );
}
