import * as Sentry from "@sentry/nextjs";
import { sentryDsn, sentryOptions } from "@/lib/sentry-options";

// Node runtime. Does nothing until SENTRY_DSN (or NEXT_PUBLIC_SENTRY_DSN) is set.
const dsn = sentryDsn();
if (dsn) Sentry.init(sentryOptions(dsn));
