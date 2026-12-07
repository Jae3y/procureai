"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CONSENT_EVENT, consentCookie, parseConsent } from "@/lib/analytics/consent";

function choose(choice: "granted" | "denied"): void {
  document.cookie = consentCookie(choice, window.location.protocol === "https:");
  const ga = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  if (ga) {
    // A GA tag that is already on the page keeps running unless told to stop.
    (window as unknown as Record<string, unknown>)[`ga-disable-${ga}`] = choice === "denied";
    window.gtag?.("consent", "update", { analytics_storage: choice });
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

/**
 * Asks once before any analytics cookie is set. "Decline" is as easy as "Accept" and is remembered for 180 days.
 * Shown only when an analytics tool is configured (`enabled`); otherwise there is nothing to consent to.
 */
export function ConsentBanner({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    setOpen(parseConsent(document.cookie) === null);
    const reopen = () => setOpen(true);
    window.addEventListener("pai:consent-open", reopen);
    return () => window.removeEventListener("pai:consent-open", reopen);
  }, [enabled]);

  if (!enabled || !open) return null;
  const answer = (choice: "granted" | "denied") => {
    choose(choice);
    setOpen(false);
    router.refresh(); // the page re-renders so Google Analytics loads (or not) to match
  };
  return (
    <div className="consent-banner" role="dialog" aria-label="Analytics cookies" aria-live="polite">
      <p>
        We&apos;d like to use analytics cookies to see which pages help and which don&apos;t. No ads, and nothing personal is sent. See the <Link href="/privacy">privacy page</Link>.
      </p>
      <div className="consent-actions">
        <button type="button" className="btn-2" onClick={() => answer("denied")}>
          Decline
        </button>
        <button type="button" className="btn-2 consent-accept" onClick={() => answer("granted")}>
          Accept
        </button>
      </div>
    </div>
  );
}

/** A footer link that lets a visitor change their mind later. */
export function CookieChoices({ enabled }: { enabled: boolean }) {
  if (!enabled) return null;
  return (
    <button type="button" className="link-button" onClick={() => window.dispatchEvent(new Event("pai:consent-open"))}>
      Cookie choices
    </button>
  );
}
