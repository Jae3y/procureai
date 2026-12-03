import { ProviderError } from "@/lib/payments/errors";

export type PaystackErrorKind =
  | "auth"
  | "access"
  | "validation"
  | "duplicate_reference"
  | "not_found"
  | "insufficient_funds"
  | "rate_limit"
  | "server"
  | "timeout"
  | "network"
  | "schema";

export type PaystackErrorInit = {
  endpoint: string;
  httpStatus?: number | undefined;
  body?: unknown;
  paystackMessage?: string | undefined;
  cause?: unknown;
};

export class PaystackError extends ProviderError {
  readonly provider = "paystack" as const;
  readonly kind: PaystackErrorKind;
  readonly outcomeKnown: boolean;
  readonly endpoint: string;
  readonly httpStatus: number | undefined;
  readonly body: unknown;
  readonly paystackMessage: string | undefined;

  constructor(kind: PaystackErrorKind, outcomeKnown: boolean, message: string, init: PaystackErrorInit) {
    super(message, { cause: init.cause });
    this.name = "PaystackError";
    this.kind = kind;
    this.outcomeKnown = outcomeKnown;
    this.endpoint = init.endpoint;
    this.httpStatus = init.httpStatus;
    this.body = init.body;
    this.paystackMessage = init.paystackMessage;
  }

  get providerMessage(): string | undefined {
    return this.paystackMessage;
  }

  get userMessage(): string {
    switch (this.kind) {
      case "auth":
        return "Payment provider credentials were rejected. Check PAYSTACK_SECRET_KEY.";
      case "access":
        return this.paystackMessage || "This payment capability is not enabled on the Paystack account.";
      case "duplicate_reference":
        return "That payment reference was already used.";
      case "not_found":
        return this.paystackMessage || "Record was not found with the payment provider.";
      case "insufficient_funds":
        return "Insufficient funds in the payout balance.";
      case "validation":
        return this.paystackMessage || "The payment provider rejected the submitted details.";
      case "rate_limit":
        return "The payment provider asked us to slow down. Please retry shortly.";
      case "timeout":
      case "network":
      case "server":
        return "The payment provider did not respond clearly. We will check the outcome automatically.";
      case "schema":
        return "The payment provider returned an unexpected response.";
    }
  }

  toJSON(): Record<string, unknown> {
    return {
      provider: this.provider,
      kind: this.kind,
      outcomeKnown: this.outcomeKnown,
      endpoint: this.endpoint,
      httpStatus: this.httpStatus,
      paystackMessage: this.paystackMessage,
      message: this.message,
    };
  }
}

export function isPaystackError(e: unknown): e is PaystackError {
  return e instanceof PaystackError;
}
