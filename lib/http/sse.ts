import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { subscribe } from "@/lib/realtime/listener";
import { tick } from "@/lib/worker/tick";
import { jsonText } from "./idempotency";

/**
 * Server-Sent Events. Every message is a full `snapshot` of the view, tagged with the id of the
 * newest timeline row it contains. EventSource reconnects on its own after a drop; the first thing
 * a (re)connected client receives is a fresh snapshot, so missed events are always backfilled and
 * the timeline is never left with a gap.
 *
 * Push comes from Postgres NOTIFY. A 15 s safety check re-reads the cursor in case a notification was
 * missed, and — where no in-process worker runs (Vercel) — drives a background tick while someone is
 * watching, so the reconciliation poller keeps working.
 */

const SAFETY_RECHECK_MS = 15_000;
const STREAM_TICK_MS = 60_000;
const URGENT_TICK_MS = 10_000;
// Gracefully close SSE streams before Vercel's 300 s maxDuration so EventSource reconnects cleanly
// (using `retry: 2000`) instead of logging a Task timed out after 300 seconds error.
const MAX_STREAM_MS = 240_000;
let lastTick = 0;

export function sseResponse(opts: {
  req: Request;
  channel: `order:${string}` | `request:${string}`;
  snapshot: () => Promise<{ cursor: string; data: unknown }>;
  maxStreamMs?: number;
}): Response {
  const encoder = new TextEncoder();
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  let maxTimer: NodeJS.Timeout | null = null;
  const timers: NodeJS.Timeout[] = [];

  const cleanup = (closeStream = false) => {
    if (closed) return;
    closed = true;
    for (const t of timers) clearInterval(t);
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
    const unsub = unsubscribe;
    unsubscribe = null;
    unsub?.();
    if (closeStream && streamController) {
      try {
        streamController.close();
      } catch {
        // already closed or canceled by the runtime
      }
    }
  };

  const resumeCursor =
    opts.req.headers.get("last-event-id")?.trim() || new URL(opts.req.url).searchParams.get("since")?.trim() || "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      streamController = controller;
      let lastCursor = resumeCursor;
      let sending = false;
      let again = false;

      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const push = async (initial = false) => {
        if (closed) return;
        if (sending) {
          again = true;
          return;
        }
        sending = true;
        try {
          do {
            again = false;
            const snap = await opts.snapshot();
            if (snap.cursor !== lastCursor) {
              lastCursor = snap.cursor;
              write(`id: ${snap.cursor}\nevent: snapshot\ndata: ${jsonText(snap.data)}\n\n`);
            } else if (initial && resumeCursor) {
              write(`id: ${snap.cursor}\nevent: up_to_date\ndata: ${jsonText({ cursor: snap.cursor })}\n\n`);
            } else if (initial) {
              lastCursor = snap.cursor;
              write(`id: ${snap.cursor}\nevent: snapshot\ndata: ${jsonText(snap.data)}\n\n`);
            }
          } while (again && !closed);
        } catch (err) {
          log.warn({ err: String(err), channel: opts.channel }, "sse snapshot failed");
          write(`event: problem\ndata: ${jsonText({ message: "Couldn't refresh; retrying." })}\n\n`);
        } finally {
          sending = false;
        }
      };

      write("retry: 2000\n\n");
      await push(true);
      if (closed) return;

      const unsub = await subscribe(opts.channel, () => void push());
      if (closed) {
        unsub();
        return;
      }
      unsubscribe = unsub;

      // Kora's webhooks and NOTIFY push changes immediately; these timers are only a safety net, kept
      // slow on purpose: every open page used to cost ~20 queries every 5 s and exhausted a free
      // database plan in days.
      const inProcessWorker = !process.env.VERCEL;
      timers.push(
        setInterval(() => void push(), SAFETY_RECHECK_MS),
        ...(inProcessWorker
          ? []
          : [
              setInterval(() => {
                // Every 60 s normally; every 10 s while a payout is waiting for Kora, so Stage 1/2 confirm fast.
                void (async () => {
                  const urgent = Date.now() - lastTick >= STREAM_TICK_MS || (await db().payout.count({ where: { status: "PENDING" } })) > 0;
                  if (!urgent) return;
                  lastTick = Date.now();
                  await tick();
                })().catch((err: unknown) => log.warn({ err: String(err) }, "stream-driven tick failed"));
              }, URGENT_TICK_MS),
            ]),
        setInterval(() => write(`: keep-alive ${Date.now()}\n\n`), 15_000),
      );

      const maxMs = opts.maxStreamMs ?? (process.env.VERCEL ? MAX_STREAM_MS : 0);
      if (maxMs > 0) {
        maxTimer = setTimeout(() => cleanup(true), maxMs);
      }
    },
    cancel() {
      cleanup();
    },
  });

  opts.req.signal.addEventListener("abort", () => cleanup(), { once: true });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...(env().DEMO_MODE ? { "X-ProcureAI-Demo": "1" } : {}),
    },
  });
}
