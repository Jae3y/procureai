import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry-options";

// Browser. Does nothing until NEXT_PUBLIC_SENTRY_DSN is set (the private SENTRY_DSN never reaches the browser).
const dsn = (process.env.NEXT_PUBLIC_SENTRY_DSN ?? "").trim();
if (dsn) Sentry.init({ ...sentryOptions(dsn), release: process.env.NEXT_PUBLIC_GIT_SHA || undefined });

export const onRouterTransitionStart = dsn ? Sentry.captureRouterTransitionStart : () => undefined;
