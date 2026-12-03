import { randomInt } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";
import { currentCorrelationId, log } from "@/lib/log";
import type { Kobo } from "@/lib/money";
import { PaystackError, type PaystackErrorKind } from "./errors";
import {
  AccountResolveData,
  BalanceList,
  BankList,
  BankTransferChargeData,
  CheckoutInitData,
  PaystackEnvelope,
  RefundData,
  TransactionVerifyData,
  TransferData,
  TransferRecipientData,
} from "./schemas";

/**
 * The single HTTP client for Paystack. Mirrors lib/kora/client.ts's safety discipline:
 *  - Every amount is integer BigInt kobo.
 *  - Safe reads (GET) retry transient failures up to 2 times; mutating money calls (POST /transfer,
 *    POST /refund) NEVER blind-retry on timeout/5xx and throw outcomeKnown = false instead.
 */

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export type PaystackClientOptions = {
  baseUrl: string;
  secretKey: string;
  simulateIdentity: boolean;
  maxChargeKobo?: Kobo;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
};

export type PaystackResult<T> = { data: T; raw: unknown; httpStatus: number; latencyMs: number };

const DEFAULT_MAX_CHARGE_KOBO: Kobo = 1_000_000_000n; // ₦10,000,000
const RETRYABLE_ATTEMPTS = 3;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(attempt: number): number {
  return 250 * 2 ** (attempt - 1) + randomInt(0, 250);
}

function classifyHttpError(status: number, message: string): { kind: PaystackErrorKind; outcomeKnown: boolean } {
  const m = message.toLowerCase();
  if (status === 401) return { kind: "auth", outcomeKnown: true };
  if (status === 403) return { kind: "access", outcomeKnown: true };
  if (status === 404) return { kind: "not_found", outcomeKnown: true };
  if (status === 429) return { kind: "rate_limit", outcomeKnown: true };
  if (status >= 400 && status < 500) {
    if (/duplicate|already (exists|been used|used)/.test(m)) return { kind: "duplicate_reference", outcomeKnown: true };
    if (/insufficient|balance is not enough/.test(m)) return { kind: "insufficient_funds", outcomeKnown: true };
    if (/not found|could not resolve|unable to resolve/.test(m)) return { kind: "not_found", outcomeKnown: true };
    return { kind: "validation", outcomeKnown: true };
  }
  return { kind: "server", outcomeKnown: false };
}

export class PaystackClient {
  private readonly baseUrl: string;
  private readonly secretKey: string;
  private readonly simulateIdentity: boolean;
  private readonly maxChargeKobo: Kobo;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private banksCache: { at: number; banks: Array<{ name: string; code: string }> } | undefined;

  constructor(opts: PaystackClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.secretKey = opts.secretKey;
    this.simulateIdentity = opts.simulateIdentity;
    this.maxChargeKobo = opts.maxChargeKobo ?? DEFAULT_MAX_CHARGE_KOBO;
    this.timeoutMs = opts.timeoutMs ?? 10_000;
    this.fetchImpl = opts.fetchImpl ?? ((input, init) => fetch(input, init));
    this.sleep = opts.sleep ?? defaultSleep;
  }

  get isTestMode(): boolean {
    return this.secretKey.startsWith("sk_test_");
  }

  get isLiveSandbox(): boolean {
    return this.isTestMode && /^https:\/\/api\.paystack\.co\b/i.test(this.baseUrl);
  }

  get identitySimulated(): boolean {
    return this.simulateIdentity;
  }

  async createBankTransferCharge(input: {
    reference: string;
    amountKobo: Kobo;
    customer: { name: string; email: string };
    accountName: string;
    narration: string;
    metadata: Record<string, string>;
  }): Promise<PaystackResult<z.output<typeof BankTransferChargeData>>> {
    if (input.amountKobo > this.maxChargeKobo) {
      throw new RangeError(`Paystack accepts at most ${this.maxChargeKobo / 100n} NGN per bank-transfer account; split the pay-in`);
    }
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    return this.call({
      method: "POST",
      path: "/charge",
      endpoint: "POST /charge",
      retry: "never",
      schema: BankTransferChargeData,
      body: {
        email: input.customer.email,
        amount: input.amountKobo.toString(),
        reference: input.reference,
        currency: "NGN",
        bank_transfer: { account_expires_at: expiresAt },
        metadata: { ...input.metadata, accountName: input.accountName, narration: input.narration },
      },
    });
  }

  async initializeCheckout(input: {
    reference: string;
    amountKobo: Kobo;
    customer: { name: string; email: string };
    narration: string;
    redirectUrl: string;
    metadata: Record<string, string>;
  }): Promise<PaystackResult<z.output<typeof CheckoutInitData>>> {
    return this.call({
      method: "POST",
      path: "/transaction/initialize",
      endpoint: "POST /transaction/initialize",
      retry: "never",
      schema: CheckoutInitData,
      body: {
        email: input.customer.email,
        amount: input.amountKobo.toString(),
        reference: input.reference,
        currency: "NGN",
        callback_url: input.redirectUrl,
        channels: ["bank_transfer", "bank"],
        metadata: { ...input.metadata, narration: input.narration },
      },
    });
  }

  async verifyTransaction(reference: string): Promise<PaystackResult<z.output<typeof TransactionVerifyData>>> {
    return this.call({
      method: "GET",
      path: `/transaction/verify/${encodeURIComponent(reference)}`,
      endpoint: "GET /transaction/verify/:reference",
      retry: "safe",
      schema: TransactionVerifyData,
    });
  }

  async createTransferRecipient(input: { name: string; bankCode: string; accountNumber: string }): Promise<PaystackResult<z.output<typeof TransferRecipientData>>> {
    return this.call({
      method: "POST",
      path: "/transferrecipient",
      endpoint: "POST /transferrecipient",
      retry: "safe",
      schema: TransferRecipientData,
      body: {
        type: "nuban",
        name: input.name,
        account_number: input.accountNumber,
        bank_code: input.bankCode,
        currency: "NGN",
      },
    });
  }

  async initiateTransfer(input: {
    reference: string;
    amountKobo: Kobo;
    recipientCode: string;
    reason: string;
  }): Promise<PaystackResult<z.output<typeof TransferData>>> {
    return this.call({
      method: "POST",
      path: "/transfer",
      endpoint: "POST /transfer",
      retry: "never",
      schema: TransferData,
      body: {
        source: "balance",
        amount: input.amountKobo.toString(),
        recipient: input.recipientCode,
        reference: input.reference,
        reason: input.reason,
      },
    });
  }

  async verifyTransfer(reference: string): Promise<PaystackResult<z.output<typeof TransferData>>> {
    return this.call({
      method: "GET",
      path: `/transfer/verify/${encodeURIComponent(reference)}`,
      endpoint: "GET /transfer/verify/:reference",
      retry: "safe",
      schema: TransferData,
    });
  }

  async initiateRefund(input: { reference: string; paymentReference: string; amountKobo: Kobo; reason: string }): Promise<PaystackResult<z.output<typeof RefundData>>> {
    return this.call({
      method: "POST",
      path: "/refund",
      endpoint: "POST /refund",
      retry: "never",
      schema: RefundData,
      body: {
        transaction: input.paymentReference,
        amount: input.amountKobo.toString(),
        currency: "NGN",
        merchant_note: `${input.reference}: ${input.reason}`,
        customer_note: input.reason,
      },
    });
  }

  async queryRefund(reference: string): Promise<PaystackResult<z.output<typeof RefundData>>> {
    return this.call({
      method: "GET",
      path: `/refund/${encodeURIComponent(reference)}`,
      endpoint: "GET /refund/:reference",
      retry: "safe",
      schema: RefundData,
    });
  }

  async getBalances(): Promise<PaystackResult<z.output<typeof BalanceList>>> {
    return this.call({
      method: "GET",
      path: "/balance",
      endpoint: "GET /balance",
      retry: "safe",
      schema: BalanceList,
    });
  }

  async getBanks(): Promise<{ banks: Array<{ name: string; code: string }>; source: string }> {
    if (this.banksCache && Date.now() - this.banksCache.at < 6 * 60 * 60 * 1000) {
      return { banks: this.banksCache.banks, source: "paystack:cache" };
    }
    const r = await this.call({
      method: "GET",
      path: "/bank?country=nigeria&currency=NGN",
      endpoint: "GET /bank",
      retry: "safe",
      schema: BankList,
    });
    const banks = r.data.filter((b) => b.active !== false).map((b) => ({ name: b.name, code: b.code }));
    if (banks.length > 0) this.banksCache = { at: Date.now(), banks };
    return { banks, source: "paystack:live" };
  }

  async resolveBankAccount(input: { accountNumber: string; bankCode: string }): Promise<PaystackResult<z.output<typeof AccountResolveData>>> {
    return this.call({
      method: "GET",
      path: `/bank/resolve?account_number=${encodeURIComponent(input.accountNumber)}&bank_code=${encodeURIComponent(input.bankCode)}`,
      endpoint: "GET /bank/resolve",
      retry: "safe",
      schema: AccountResolveData,
    });
  }

  private async call<S extends z.ZodType>(spec: {
    method: "GET" | "POST";
    path: string;
    endpoint: string;
    retry: "safe" | "never";
    schema: S;
    body?: unknown;
  }): Promise<PaystackResult<z.output<S>>> {
    const attempts = spec.retry === "safe" ? RETRYABLE_ATTEMPTS : 1;
    let lastError: PaystackError | undefined;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await this.attempt(spec);
      } catch (err) {
        if (!(err instanceof PaystackError)) throw err;
        lastError = err;
        const retryable = spec.retry === "safe" && (err.kind === "timeout" || err.kind === "network" || err.kind === "server" || err.kind === "rate_limit");
        if (!retryable || attempt >= attempts) throw err;
        await this.sleep(backoffMs(attempt));
      }
    }
    throw lastError ?? new PaystackError("server", false, `${spec.endpoint} failed`, { endpoint: spec.endpoint });
  }

  private async attempt<S extends z.ZodType>(spec: {
    method: "GET" | "POST";
    path: string;
    endpoint: string;
    schema: S;
    body?: unknown;
  }): Promise<PaystackResult<z.output<S>>> {
    const url = `${this.baseUrl}${spec.path}`;
    const started = performance.now();
    let response: Response;
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.secretKey}`,
        Accept: "application/json",
        "X-Correlation-Id": currentCorrelationId(),
      };
      const init: RequestInit = { method: spec.method, headers, signal: AbortSignal.timeout(this.timeoutMs) };
      if (spec.body !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(spec.body);
      }
      response = await this.fetchImpl(url, init);
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      const kind: PaystackErrorKind = timedOut ? "timeout" : "network";
      log.warn({ endpoint: spec.endpoint, kind, reason: String(err) }, "paystack transport error");
      throw new PaystackError(kind, false, `${spec.endpoint}: ${timedOut ? "timed out" : "network failure"}`, { endpoint: spec.endpoint, cause: err });
    }

    const latencyMs = Math.round(performance.now() - started);
    let raw: unknown = null;
    const text = await response.text();
    try {
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = { rawText: text.slice(0, 500) };
    }

    const envelope = PaystackEnvelope.safeParse(raw);
    const paystackMessage = envelope.success ? envelope.data.message : undefined;

    if (!response.ok || (envelope.success && !envelope.data.status)) {
      const { kind, outcomeKnown } = classifyHttpError(response.status, paystackMessage ?? text);
      log.warn({ endpoint: spec.endpoint, httpStatus: response.status, kind, latencyMs }, "paystack api error");
      throw new PaystackError(kind, outcomeKnown, `${spec.endpoint} failed (${response.status}): ${paystackMessage ?? "unknown error"}`, {
        endpoint: spec.endpoint,
        httpStatus: response.status,
        body: raw,
        paystackMessage,
      });
    }

    if (!envelope.success) {
      throw new PaystackError("schema", false, `${spec.endpoint} returned an unexpected envelope`, {
        endpoint: spec.endpoint,
        httpStatus: response.status,
        body: raw,
      });
    }

    const parsed = spec.schema.safeParse(envelope.data.data);
    if (!parsed.success) {
      throw new PaystackError("schema", false, `${spec.endpoint} returned an unexpected shape`, {
        endpoint: spec.endpoint,
        httpStatus: response.status,
        body: raw,
      });
    }
    return { data: parsed.data, raw, httpStatus: response.status, latencyMs };
  }
}

let defaultClient: PaystackClient | undefined;

export function paystack(): PaystackClient {
  if (!defaultClient) {
    const e = env();
    if (!e.PAYSTACK_SECRET_KEY) {
      throw new PaystackError("auth", true, "PAYSTACK_SECRET_KEY is not configured", { endpoint: "init" });
    }
    defaultClient = new PaystackClient({
      baseUrl: e.PAYSTACK_BASE_URL,
      secretKey: e.PAYSTACK_SECRET_KEY,
      simulateIdentity: e.SIMULATE_IDENTITY,
      maxChargeKobo: BigInt(e.PAYSTACK_MAX_CHARGE_NAIRA) * 100n,
    });
  }
  return defaultClient;
}

/** Test hook. */
export function setPaystackClientForTests(client: PaystackClient | undefined): void {
  defaultClient = client;
}
