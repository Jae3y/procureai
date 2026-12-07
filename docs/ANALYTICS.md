# Product analytics (PostHog) and error monitoring (Sentry)

Both are **off until their environment variables are set**. With nothing set the site behaves exactly as before: no scripts, no network calls, no errors.

## Environment variables (set in Vercel → Project → Settings → Environment Variables)

| Variable | Needed for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_POSTHOG_KEY` | PostHog | The project API key (`phc_…`). Public by design. One key switches on both the browser pageviews and the server events. |
| `NEXT_PUBLIC_POSTHOG_HOST` | PostHog | Optional. Defaults to `https://eu.i.posthog.com` (the EU cloud, where our project lives). Use `https://us.i.posthog.com` only for a US project. |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry in the browser | The DSN (`https://…@o….ingest.sentry.io/…`). Public by design. |
| `SENTRY_DSN` | Sentry on the server | Same DSN. Already used by the existing reporter in `lib/notify/sentry.ts`; the new SDK reuses it. |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | Readable stack traces | Optional. Only at build time, to upload source maps. Keep the token secret (not `NEXT_PUBLIC_`). Without it the build uploads nothing. |

The release tag comes from Vercel's `VERCEL_GIT_COMMIT_SHA` automatically. Existing: `NEXT_PUBLIC_GA_MEASUREMENT_ID` (Google Analytics), which now also waits for consent.

## Consent

Nothing analytics-related loads until the visitor presses **Accept** on the banner. The choice is the first-party cookie `pai_consent` (`granted` / `denied`, 180 days); "not asked yet" counts as no. Visitors can change their mind from **Cookie choices** in the footer. Before this change Google Analytics loaded for everyone; it now follows the same rule.

- PostHog in the browser (`posthog-js`) is downloaded only after consent: pageviews only, no autocapture, **no session replay**, no surveys. URLs are cleaned before sending (no query string, no `#fragment`, `/v/<token>`, `/r/<id>` and `/orders/<id>` blanked). Signed-in visitors are identified by their internal account id only.
- First-touch `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` and `ref` are registered on the visitor once.

## Business events

Sent by the background tick (`lib/analytics/sweep.ts`), which reads the database. They are **not** fired from the sign-up, order or payment code, so payment logic is untouched and a PostHog outage cannot slow a sign-up. Each event has a fixed id (PostHog stores a repeat once). The first pass after the key is set starts from "now"; nothing older is back-filled. On Vercel the tick runs on the daily cron and whenever an order page is open, so events can arrive up to a day late; their timestamps are the real ones.

| Event | When |
| --- | --- |
| `buyer_signup_completed` | A buyer account is opened (not one from the vendor form). Carries `method`, UTM, `ref` and `heard_from`. |
| `vendor_signup_completed` | A vendor registers. Carries UTM, `ref` and `heard_from`. |
| `request_created` | A signed-in buyer posts a (non-demo) request. |
| `activated` | A buyer's first real request, the same rule as the growth-stats endpoint's `activations`. |
| `quote_received` | A vendor's quote arrives on a buyer's request. |
| `order_started` | A buyer approves a quote. |
| `payment_completed` | The order is paid and held, **only when payments are live** (Kora live keys). |
| `payment_completed_test` | The same thing with sandbox keys or in demo mode. Never count it as revenue. |

Demo requests produce no events. The people in events are internal ids (`Account.id`; `vendor_<id>` for a vendor with no account). Properties are limited to a fixed list in `lib/analytics/events.ts` (campaign tags, `heard_from`, `method`, opaque request/quote/order ids, and for payments `amount_minor`, `currency`, `payments_mode`). No email, phone, name, address, bank detail or order contents are ever sent; `tests/unit/analytics.test.ts` and `tests/integration/analytics-sweep.test.ts` enforce it.

### How did you hear about us?

Optional on the buyer sign-up, the welcome step after Google sign-in and the seller registration (never blocks anything). Choices: a reply or post from the founder (`FOUNDER`), search, a friend or colleague, social media, other (with a short note). Saved on `Account.heardFrom` / `VendorContact.heardFrom`; the note goes in `heardFromDetail`. The answer is sent as the lower-case `heard_from` property (`founder`, `search`, `friend`, `social`, `other`), and counted in the growth-stats field `signups_by_heard_from` (buyer sign-ups plus vendor registrations of the day; `unknown` when skipped). The free-text note stays in the database: it is not sent to PostHog and not in the stats. Older answers (`whatsapp`, `instagram`, `x`, `facebook`, `event`) still show under their own names.

## Sentry

`@sentry/nextjs` runs in the browser, Node and Edge, only with a DSN. `sendDefaultPii: false`, no tracing, no replay; a `beforeSend` removes the user, masks emails and phone numbers, drops payment/bank/password fields, and blanks private links. Error boundaries (`error.tsx`) cover the main routes and report there. Existing server-side reports (`reportError`) are unchanged.

## Checking it works

1. Set the variables, redeploy, open the site, press Accept, browse two pages: **PostHog → Activity** shows `$pageview` events (the project had none before).
2. Sign up on a test account with `?utm_source=test`: `buyer_signup_completed` appears after the next tick.
3. Throw a test error in the browser console on a page: Sentry shows it with the commit SHA as the release.

## Form steps (funnel)

Sent from the browser, only after consent (`lib/analytics/steps.ts`): `signup_step`, `welcome_step`, `seller_step` (each with `step` 0, 1 or 2), `welcome_done` (`intent`) and `seller_registered` (`payout_given`, `cac_given`). Nothing typed into a field is ever sent. In PostHog, build a funnel from `signup_step` step 0 to step 2 to `buyer_signup_completed`, and `seller_step` 0 to `seller_registered`, to see where people stop. Session replay stays off by design.

## Keeping Sentry quota safe

In Sentry, set an alert for any new issue whose path contains `payout`, `approve` or `webhooks`, and turn on spike protection so one bug cannot use a month's allowance. If tracing is ever added, sample at about 10% and only the money routes.
