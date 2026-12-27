import { alertOwner } from "@/lib/notify/alerts";
import { reportError } from "@/lib/notify/sentry";
import { runAfterResponse } from "./after";
import { z } from "zod";
import { DomainError } from "@/lib/domain/errors";
import { EnvError } from "@/lib/env";
import { isKoraError } from "@/lib/kora/errors";
import { currentCorrelationId, log, withLogContext } from "@/lib/log";
import { errorReply, jsonText, withIdempotency } from "./idempotency";
import { isMultipartRequest, parseMultipartRequest } from "./multipart";
import { rateLimit } from "./rate-limit";
import { sha256Hex } from "@/lib/crypto";
import { ADMIN_COOKIE, BUYER_COOKIE, accountCookieName, clientIp, rateSubject, readCookie } from "./session";

/**
 * Every API route goes through here: Zod-validated input, typed error → status mapping (no raw Kora
 * payloads leak), optional rate limits, optional Idempotency-Key, a correlation id on every response.
 */

export type Reply = { status?: number; body: unknown; cookies?: string[]; headers?: Record<string, string> };

type Handler<I, P> = (args: { input: I; params: P; req: Request; ip: string; subject: string }) => Promise<Reply>;

export type RouteOptions<I, P> = {
  name: string;
  input?: z.ZodType<I>;
  /** Honour the Idempotency-Key header (mutating routes). */
  idempotent?: boolean;
  /** Also accept binary `multipart/form-data` uploads alongside JSON on this route. */
  multipart?: { maxBodyBytes?: number; fileFields?: ReadonlyArray<string>; booleanFields?: ReadonlyArray<string> };
  limits?: (args: { params: P; ip: string; subject: string; input: I }) => Array<{ key: string; limit: number; windowSeconds: number }>;
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}, cookies: string[] = []): Response {
  const nullBody = status === 204 || status === 304;
  const h = new Headers({
    ...(nullBody ? {} : { "Content-Type": "application/json" }),
    "Cache-Control": "no-store",
    "x-correlation-id": currentCorrelationId(),
    ...headers,
  });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(nullBody ? null : jsonText(body), { status, headers: h });
}

/**
 * Browsers attach an Origin header to every cross-site write. Cookies are already SameSite=Lax; this
 * is the second lock. Servers (Kora, cron) send no Origin and aren't affected.
 */
function rejectCrossSite(req: Request): void {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch (bad) {
    log.warn({ origin, reason: String(bad) }, "unreadable Origin header");
  }
  if (host && originHost !== host) throw new DomainError("cross_site", "This request came from another site.", 403);
}

/** Who is asking, as far as the session cookies and the Authorization header say. Never stored or logged in the clear. */
function callerFingerprint(req: Request): string {
  const sessions = [accountCookieName(), BUYER_COOKIE, ADMIN_COOKIE].map((name) => readCookie(req, name) ?? "");
  return sha256Hex([...sessions, req.headers.get("authorization") ?? ""].join("\n")).slice(0, 16);
}

export function route<I = undefined, P extends Record<string, string> = Record<string, string>>(
  opts: RouteOptions<I, P>,
  handler: Handler<I, P>,
): (req: Request, ctx: { params: Promise<P> }) => Promise<Response> {
  return (req, ctx) =>
    withLogContext({}, async () => {
      const ip = clientIp(req);
      const subject = rateSubject(req, ip);
      try {
        rejectCrossSite(req);
        const params = await ctx.params;
        let raw = "";
        let input = undefined as I;
        if (opts.input) {
          let parsedBody: unknown = {};
          if (req.method !== "GET" && opts.multipart && isMultipartRequest(req)) {
            const mp = await parseMultipartRequest(req, {
              maxBodyBytes: opts.multipart.maxBodyBytes ?? 2_000_000,
              ...(opts.multipart.fileFields ? { fileFields: opts.multipart.fileFields } : {}),
              ...(opts.multipart.booleanFields ? { booleanFields: opts.multipart.booleanFields } : {}),
            });
            parsedBody = mp.fields;
            raw = mp.rawFingerprint;
          } else {
            raw = req.method === "GET" ? "" : await req.text();
            if (raw.trim()) {
              try {
                parsedBody = JSON.parse(raw);
              } catch {
                throw new DomainError("bad_json", "The request body is not valid JSON.", 400);
              }
            }
          }
          const r = opts.input.safeParse(parsedBody);
          if (!r.success) {
            throw new DomainError("invalid_input", "Some fields are missing or invalid.", 400, {
              issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
            });
          }
          input = r.data;
        }
        for (const l of opts.limits?.({ params, ip, subject, input }) ?? []) await rateLimit(l.key, l.limit, l.windowSeconds);

        const run = async () => {
          const reply = await handler({ input, params, req, ip, subject });
          return { status: reply.status ?? 200, body: reply.body, cookies: reply.cookies ?? [], headers: reply.headers ?? {} };
        };

        const key = req.headers.get("idempotency-key");
        if (opts.idempotent && key) {
          let cookies: string[] = [];
          let extraHeaders: Record<string, string> = {};
          // The stored reply is replayed without running the handler (and its permission checks) again, so
          // the key is bound to who is asking: someone else repeating it starts a request of their own.
          const result = await withIdempotency(`${opts.name}:${JSON.stringify(params)}:${callerFingerprint(req)}`, key, raw, async () => {
            const r = await run();
            cookies = r.cookies;
            extraHeaders = r.headers;
            return { status: r.status, body: r.body };
          });
          return json(result.body, result.status, { ...extraHeaders, ...(result.replayed ? { "Idempotent-Replay": "true" } : {}) }, cookies);
        }
        const r = await run();
        return json(r.body, r.status, r.headers, r.cookies);
      } catch (err) {
        if (err instanceof DomainError) {
          if (err.status >= 500) log.error({ err, route: opts.name }, "route failed");
          const reply = errorReply(err);
          return json(reply.body, reply.status, err.code === "rate_limited" ? { "Retry-After": String(err.details?.retryAfter ?? 60) } : {});
        }
        if (isKoraError(err)) {
          log.warn({ route: opts.name, kora: err.toJSON() }, "route: kora error");
          const reply = errorReply(err);
          return json(reply.body, reply.status);
        }
        if (err instanceof EnvError) {
          log.error({ problems: err.problems }, "environment not configured");
          return json({ error: { code: "not_configured", message: err.message } }, 503);
        }
        log.error({ err, route: opts.name }, "unhandled route error");
        const cid = currentCorrelationId();
        runAfterResponse("sentry-report", () => reportError(err, { where: `route:${opts.name}`, correlationId: cid }));
        runAfterResponse("owner-alert", () =>
          alertOwner(`route:${opts.name}`, "Something broke on the site", [
            `An unexpected error happened in "${opts.name}". The person saw "Something went wrong on our side."`,
            `Error: ${err instanceof Error ? err.message.slice(0, 200) : "unknown"}`,
            `Correlation id (search the logs for it): ${cid ?? "none"}`,
          ]).then(() => undefined),
        );
        return json({ error: { code: "internal", message: "Something went wrong on our side.", correlationId: currentCorrelationId() } }, 500);
      }
    });
}

export const Empty = z.object({}).strict().optional().transform(() => undefined);
