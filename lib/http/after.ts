import { after } from "next/server";
import { log } from "@/lib/log";
import { reportError } from "@/lib/notify/sentry";

/**
 * Run work after the HTTP response is sent. Inside a Next request this is `after()` (which keeps a
 * Vercel function alive via waitUntil); outside one (scripts, tests) Next throws, and the work is
 * scheduled on the event loop instead. Failures are logged — the work it runs (outbox processing)
 * is also picked up by the background tick, so nothing depends on this succeeding.
 */

/** Work scheduled on the event loop (no request scope), so tests can wait for it to finish. */
const scheduled = new Set<Promise<void>>();

/**
 * Resolves once every piece of event-loop-scheduled after-response work, including work it schedules in turn,
 * has finished. Tests call this between tests so a webhook's background outbox pass from one test can't still be
 * running (and briefly holding a lock on a new event) when the next test starts.
 */
export async function settleAfterResponse(): Promise<void> {
  while (scheduled.size > 0) await Promise.allSettled([...scheduled]);
}

export function runAfterResponse(label: string, work: () => Promise<unknown>): void {
  const guarded = async () => {
    try {
      await work();
    } catch (err) {
      log.error({ err, label }, "after-response work failed; the background tick will retry");
      // Not for the reporter itself, or a failing Sentry call would report itself.
      if (label !== "sentry-report") await reportError(err, { where: `after:${label}` });
    }
  };
  try {
    after(guarded);
  } catch (outsideRequest) {
    log.debug({ label, reason: String(outsideRequest) }, "no request scope; scheduling on the event loop");
    const done = new Promise<void>((resolve) => {
      setImmediate(() => void guarded().finally(resolve));
    });
    scheduled.add(done);
    void done.finally(() => scheduled.delete(done));
  }
}
