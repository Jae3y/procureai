import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { tick } from "@/lib/worker/tick";
import { runAfterResponse } from "./after";
import type { Reply } from "./route";

/**
 * Mobile-friendly sync cursors (`ETag` + `X-Sync-Cursor`) and foreground reconciliation ticking.
 *
 * Mobile operating systems suspend long-lived SSE connections whenever an app enters the background or cell radios
 * switch towers. Returning a deterministic cursor on `GET /api/orders/:id`, `GET /api/requests/:id` and
 * `GET /api/vendors/:token` lets mobile clients poll or resume with `If-None-Match` (or `?since=<cursor>`) and receive
 * a zero-payload `304 Not Modified` when nothing changed — while also driving the background reconciliation tick on
 * serverless hosts without needing an open SSE stream.
 */

const NORMAL_TICK_MS = 60_000;
const URGENT_TICK_MS = 10_000;
let lastForegroundTick = 0;

export function maybeTriggerForegroundTick(urgentHint = false): void {
  if (!process.env.VERCEL) return;
  const elapsed = Date.now() - lastForegroundTick;
  if (elapsed < (urgentHint ? URGENT_TICK_MS : NORMAL_TICK_MS)) return;
  lastForegroundTick = Date.now();
  runAfterResponse("foreground-sync-tick", async () => {
    try {
      const shouldRun = urgentHint || elapsed >= NORMAL_TICK_MS || (await db().payout.count({ where: { status: "PENDING" } })) > 0;
      if (shouldRun) await tick();
    } catch (err) {
      log.warn({ err: String(err) }, "foreground sync tick failed");
    }
  });
}

function normalizeEtag(raw: string): string {
  return raw.trim().replace(/^W\//i, "").replace(/^"+|"+$/g, "");
}

export function clientMatchesCursor(req: Request, cursor: string): boolean {
  const since = new URL(req.url).searchParams.get("since")?.trim();
  if (since && since === cursor) return true;
  const ifNoneMatch = req.headers.get("if-none-match");
  if (!ifNoneMatch) return false;
  return ifNoneMatch
    .split(",")
    .map(normalizeEtag)
    .some((candidate) => candidate === "*" || candidate === cursor);
}

export function syncReply(req: Request, cursor: string, body: unknown, opts: { urgentTick?: boolean } = {}): Reply {
  maybeTriggerForegroundTick(Boolean(opts.urgentTick));
  const headers = {
    ETag: `"${cursor}"`,
    "X-Sync-Cursor": cursor,
  };
  if (clientMatchesCursor(req, cursor)) {
    return { status: 304, body: null, headers };
  }
  return { status: 200, body, headers };
}
