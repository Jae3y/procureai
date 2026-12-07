import type { CaptureResult, PostHog } from "posthog-js";
import { attributionFromLanding } from "@/lib/attribution";
import { parseConsent, posthogHost, posthogKey, posthogUiHost } from "./consent";
import { sanitizeProperties } from "./redact";

/**
 * The browser side of PostHog. This module is only ever loaded with a dynamic import() after the visitor has accepted
 * analytics, so posthog-js is not even downloaded for anyone who has not. Pageviews only: no autocapture, no
 * session replay, no surveys, no heatmaps, no feature-flag calls. The business events (sign-ups, requests, orders,
 * payments) come from the server (lib/analytics/sweep.ts), keyed by the same internal user id.
 */

let ph: PostHog | null = null;
let started: Promise<PostHog | null> | null = null;
let identifiedAs: string | null = null;

/** Strips query strings, fragments, tokens and anything personal from an event before it leaves the browser. */
export function beforeSend(cr: CaptureResult | null): CaptureResult | null {
  if (!cr) return cr;
  // PostHog's own project token lives in properties.token and must survive: without it every event is dropped at the source.
  const token = (cr.properties as Record<string, unknown> | undefined)?.token;
  const clean = sanitizeProperties(cr.properties) as CaptureResult["properties"];
  if (token !== undefined) (clean as Record<string, unknown>).token = token;
  return { ...cr, properties: clean, ...(cr.$set ? { $set: undefined } : {}), ...(cr.$set_once ? { $set_once: undefined } : {}) };
}

export const POSTHOG_CONFIG = {
  autocapture: false,
  capture_pageview: false, // sent by hand on each route change, below
  capture_pageleave: false,
  disable_session_recording: true,
  disable_surveys: true,
  disable_web_experiments: true,
  capture_dead_clicks: false,
  capture_exceptions: false,
  advanced_disable_flags: true,
  person_profiles: "identified_only",
  respect_dnt: true,
  mask_personal_data_properties: true,
  persistence: "localStorage+cookie",
} as const;

/** Starts PostHog (once). Resolves to null, doing nothing, when no key is configured. */
export function startAnalytics(userId: string | null): Promise<PostHog | null> {
  const key = posthogKey();
  if (!key) return Promise.resolve(null);
  started ??= import("posthog-js")
    .then(({ default: posthog }) => {
      posthog.init(key, { ...POSTHOG_CONFIG, api_host: posthogHost(), ui_host: posthogUiHost(), before_send: beforeSend });
      ph = posthog;
      // First touch: where this visitor came from, kept once for the life of the browser profile.
      const touch = attributionFromLanding(new URL(window.location.href), document.referrer || null, window.location.host);
      if (touch) {
        posthog.register_once({
          ...(touch.utmSource ? { utm_source: touch.utmSource } : {}),
          ...(touch.utmMedium ? { utm_medium: touch.utmMedium } : {}),
          ...(touch.utmCampaign ? { utm_campaign: touch.utmCampaign } : {}),
          ...(touch.utmContent ? { utm_content: touch.utmContent } : {}),
          ...(touch.ref ? { ref: touch.ref } : {}),
        });
      }
      return posthog;
    })
    .catch(() => null);
  return started.then((p) => {
    // Identify by the internal id only; a visitor who signs in later is merged with their earlier pageviews.
    // The visitor may have withdrawn while posthog-js was still loading: look again before turning anything on.
    if (!p || parseConsent(document.cookie) !== "granted") return null;
    p.opt_in_capturing(); // also after a withdrawal and a later re-accept
    flushSteps(p);
    if (userId && identifiedAs !== userId) {
      p.identify(userId);
      identifiedAs = userId;
    } else if (!userId && identifiedAs) {
      p.reset(); // signed out: later pageviews must not carry the previous account
      identifiedAs = null;
    }
    return p;
  });
}

export function capturePageview(): void {
  ph?.capture("$pageview");
}

/** Funnel steps that happened before PostHog finished starting (a form's first screen shows as the page loads). */
const waiting: Array<[string, Record<string, string | number | boolean>]> = [];

/** A funnel step (which screen of a form a visitor reached). Fixed names and plain values only; goes through the same cleaning as pageviews. */
export function captureStep(event: string, props: Record<string, string | number | boolean>): void {
  if (ph) ph.capture(event, props);
  else if (waiting.length < 20) waiting.push([event, props]); // sent as soon as startAnalytics has opted the visitor in
}

function flushSteps(p: PostHog): void {
  for (const [event, props] of waiting.splice(0)) p.capture(event, props);
}

/** The visitor took consent back: stop sending and forget this browser. */
export function stopAnalytics(): void {
  identifiedAs = null;
  const off = (p: PostHog | null) => {
    p?.opt_out_capturing();
    p?.reset();
  };
  // Only a real withdrawal forgets queued steps; the harmless stop at page start (before consent is read) must not.
  if (parseConsent(document.cookie) !== "granted") waiting.length = 0;
  if (ph) off(ph);
  else void started?.then(off); // still loading: switch it off the moment it exists
}
