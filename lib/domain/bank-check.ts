import { env } from "@/lib/env";
import { rateLimit } from "@/lib/http/rate-limit";
import { DomainError } from "@/lib/domain/errors";
import { log } from "@/lib/log";
import { isProviderError, payments, providerFor } from "@/lib/payments";

export type BankResolveResult =
  | { status: "verified"; accountName: string }
  | { status: "invalid"; message: string }
  | { status: "skipped" | "unavailable"; accountName: null; message: string };

const INVALID_ACCOUNT_MSG =
  "We couldn't find that account number at the selected bank. Check the bank and 10-digit number.";

const DEFERRED_MESSAGE = "Your account will be confirmed live before your first payout.";

/**
 * Takes one lookup from today's site-wide budget. The sign-up form is public and a provider may bill each lookup, so
 * the budget caps the most a stranger can cost. False means the budget is spent: the caller skips the live lookup.
 */
export async function takeLookupBudget(): Promise<boolean> {
  const cap = env().VENDOR_BANK_LOOKUPS_PER_DAY;
  if (cap <= 0) return false;
  try {
    await rateLimit("vbank:daily-budget", cap, 86_400);
    return true;
  } catch (err) {
    if (err instanceof DomainError && err.code === "rate_limited") return false;
    throw err;
  }
}

/**
 * Resolves a vendor's payout bank account at registration time so mistyped or fake account numbers
 * are caught immediately, without costing a per-lookup fee when Paystack's NIBSS resolver is available.
 * Never replaces the pre-payout identity check at approval time.
 */
export async function resolveVendorBank(bankCode: string, accountNumber: string): Promise<BankResolveResult> {
  const e = env();
  const usePaystack = Boolean(e.PAYSTACK_SECRET_KEY) && process.env.VITEST !== "true";
  const noTestDouble = e.KORA_BASE_URL.startsWith("http://127.0.0.1:1");
  const resolver = usePaystack
    ? providerFor("paystack")
    : !noTestDouble && !payments().identitySimulated
      ? payments()
      : null;

  if (!resolver) {
    return {
      status: "skipped",
      accountName: null,
      message: DEFERRED_MESSAGE,
    };
  }

  if (!(await takeLookupBudget())) {
    log.info({ bankCode }, "signup bank lookup budget for today is spent; deferring to the pre-payout check");
    return { status: "skipped", accountName: null, message: DEFERRED_MESSAGE };
  }

  try {
    const res = await resolver.verifyBankAccount({ bankCode, accountNumber, consent: true });
    const name = res.data.accountName.trim();
    if (!name) return { status: "invalid", message: INVALID_ACCOUNT_MSG };
    return { status: "verified", accountName: name };
  } catch (err) {
    if (!isProviderError(err)) throw err;
    const msg = err.message;
    const isUnknownAccount =
      (err.kind === "not_found" || (err.kind === "validation" && /account/i.test(msg))) &&
      !/bank code|limit|test/i.test(msg);
    if (isUnknownAccount) return { status: "invalid", message: INVALID_ACCOUNT_MSG };

    if (/test mode|daily limit/i.test(msg)) {
      log.info({ bankCode }, "signup bank resolve hit test-mode daily limit; deferring to pre-payout check");
      return {
        status: "skipped",
        accountName: null,
        message: DEFERRED_MESSAGE,
      };
    }

    log.warn({ bankCode, kind: err.kind, err: msg }, "signup bank resolve unavailable");
    return {
      status: "unavailable",
      accountName: null,
      message: DEFERRED_MESSAGE,
    };
  }
}
