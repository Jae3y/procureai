import { parseConsent } from "./consent";

/**
 * Records which screen of the sign-up, welcome or seller form a visitor reached, so the funnel shows where people stop.
 * Does nothing unless the visitor accepted analytics, and loads nothing for anyone who did not. Properties: the step
 * number and yes/no flags only, never anything typed into a field.
 */
export function trackStep(event: "signup_step" | "welcome_step" | "seller_step" | "seller_registered" | "welcome_done", props: Record<string, string | number | boolean> = {}): void {
  if (typeof document === "undefined" || parseConsent(document.cookie) !== "granted") return;
  void import("./client").then((m) => m.captureStep(event, props)).catch(() => undefined);
}
