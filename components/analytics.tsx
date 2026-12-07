"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { analyticsAllowed, CONSENT_EVENT } from "@/lib/analytics/consent";

/**
 * Starts PostHog in the browser, but only after the visitor has accepted analytics (the pai_consent cookie), and stops
 * it again if they withdraw. Renders nothing. With no NEXT_PUBLIC_POSTHOG_KEY the client module returns at once and
 * posthog-js is never downloaded.
 *
 * `userId` is the signed-in account's internal id (never an email or name), or null.
 */
export function Analytics({ userId, enabled }: { userId: string | null; enabled: boolean }) {
  const pathname = usePathname();
  const [granted, setGranted] = useState(false);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const read = () => setGranted(analyticsAllowed(enabled, document.cookie));
    read();
    window.addEventListener(CONSENT_EVENT, read);
    return () => window.removeEventListener(CONSENT_EVENT, read);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void import("@/lib/analytics/client").then(async (m) => {
      if (!granted) {
        m.stopAnalytics();
        last.current = null;
        return;
      }
      const p = await m.startAnalytics(userId);
      if (cancelled || !p) return;
      if (last.current !== pathname) {
        last.current = pathname;
        m.capturePageview();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, granted, userId, pathname]);

  return null;
}
