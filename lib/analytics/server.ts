import { log } from "@/lib/log";
import { posthogHost, posthogKey } from "./consent";
import type { CapturePayload } from "./events";

/**
 * Sends business events to PostHog's batch endpoint over plain HTTPS: no extra SDK on the server, nothing to
 * break a build. Off (returns false, sends nothing) until NEXT_PUBLIC_POSTHOG_KEY is set. Never throws:
 * analytics must not break a request or the background job that calls it.
 */

export function analyticsServerEnabled(): boolean {
  return posthogKey() !== "";
}

export async function captureBatch(payloads: readonly CapturePayload[], fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const key = posthogKey();
  if (!key || payloads.length === 0) return false;
  try {
    const res = await fetchImpl(`${posthogHost()}/batch/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        // distinct_id is given both at the top and inside properties: PostHog reads either.
        batch: payloads.map((p) => ({ event: p.event, distinct_id: p.distinct_id, uuid: p.uuid, timestamp: p.timestamp, properties: { ...p.properties, distinct_id: p.distinct_id } })),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) log.warn({ status: res.status }, "posthog refused the event batch");
    return res.ok;
  } catch (err) {
    log.warn({ err: String(err) }, "could not send events to posthog");
    return false;
  }
}
