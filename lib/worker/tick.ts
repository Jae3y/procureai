import { sweepAnalytics } from "@/lib/analytics/sweep";
import { log } from "@/lib/log";
import { runLifecycle } from "@/lib/notify/lifecycle";
import { flushNotificationEmails } from "@/lib/notify/notifications";
import { flushNotificationPushes } from "@/lib/notify/push";
import { pruneHousekeeping } from "./housekeeping";
import { processOutboxBatch } from "./outbox";
import { pollOnce } from "./poller";
import { moveDbPhotosToStorage } from "@/lib/storage/photos";

/**
 * One background pass: drain due outbox rows, then reconcile anything Kora hasn't told us about.
 * Called by the in-process loop (local / long-running server), by Vercel Cron via /api/cron/tick,
 * and opportunistically while an order's SSE stream is open.
 */

let running: Promise<TickReport> | null = null;

export type TickReport = {
  outbox: Awaited<ReturnType<typeof processOutboxBatch>>;
  poll: Awaited<ReturnType<typeof pollOnce>>;
  emails: Awaited<ReturnType<typeof flushNotificationEmails>>;
  pushes: Awaited<ReturnType<typeof flushNotificationPushes>>;
  lifecycle: Awaited<ReturnType<typeof runLifecycle>>;
  photos: Awaited<ReturnType<typeof moveDbPhotosToStorage>>;
  housekeeping: Awaited<ReturnType<typeof pruneHousekeeping>>;
  analytics: Awaited<ReturnType<typeof sweepAnalytics>>;
};

export function tick(): Promise<TickReport> {
  // Never overlap passes within one process; other processes are kept apart by row locks.
  if (running) return running;
  running = (async () => {
    try {
      const outbox = await processOutboxBatch();
      const poll = await pollOnce();
      const emails = await flushNotificationEmails();
      const pushes = await flushNotificationPushes().catch((err: unknown) => {
        log.error({ err }, "push notifications failed; next pass retries");
        return { sent: 0, failed: 0, disabled: 0 };
      });
      const lifecycle = await runLifecycle().catch((err: unknown) => {
        log.error({ err }, "lifecycle emails failed");
        return { sent: 0, skipped: 0 };
      });
      // Housekeeping last: money work above always runs first.
      const photos = await moveDbPhotosToStorage().catch((err: unknown) => {
        log.error({ err }, "moving photos to file storage failed; next pass retries");
        return { moved: 0, skipped: 0 };
      });
      const housekeeping = await pruneHousekeeping().catch((err: unknown) => {
        log.error({ err }, "housekeeping cleanup failed; next pass retries");
        return { rateLimits: 0, idempotencyKeys: 0, accountTokens: 0, deviceSessions: 0 };
      });
      // Product analytics last of all and never fatal: a PostHog problem must not hold up the money work above.
      const analytics = await sweepAnalytics().catch((err: unknown) => {
        log.warn({ err: String(err) }, "analytics sweep failed; next pass retries");
        return { sent: 0, skipped: null } as Awaited<ReturnType<typeof sweepAnalytics>>;
      });
      if (outbox.processed || outbox.retried || outbox.parked || poll.charges || poll.payouts || poll.refunds || poll.healed || poll.errors || emails.sent || emails.failed || pushes.sent || pushes.failed) {
        log.info({ outbox, poll, emails, pushes }, "tick");
      }
      return { outbox, poll, emails, pushes, lifecycle, photos, housekeeping, analytics };
    } finally {
      running = null;
    }
  })();
  return running;
}

let loop: NodeJS.Timeout | null = null;

export function startBackgroundLoop(intervalMs = 5_000): void {
  if (loop) return;
  log.info({ intervalMs }, "background loop started (outbox + reconciliation poller)");
  loop = setInterval(() => {
    tick().catch((err: unknown) => log.error({ err }, "background tick failed"));
  }, intervalMs);
  loop.unref();
}

export function stopBackgroundLoop(): void {
  if (loop) clearInterval(loop);
  loop = null;
}
