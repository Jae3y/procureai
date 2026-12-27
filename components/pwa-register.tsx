"use client";

import { useEffect } from "react";

/** Registers /sw.js silently so installed PWAs and Web Push notifications work on mobile and desktop. */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Service workers are unavailable in private windows or restricted WebViews; the app works normally without one.
    });
  }, []);
  return null;
}
