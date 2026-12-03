import { z } from "zod";
import type { Kobo } from "@/lib/money";

/** Paystack amounts are integer kobo on the wire; convert directly to BigInt without floats. */
const koboInt = z
  .union([z.number().int(), z.string().regex(/^-?\d+$/)])
  .transform((v): Kobo => BigInt(v));

export const PaystackEnvelope = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.unknown().optional(),
});

export const BankTransferChargeData = z.object({
  reference: z.string(),
  status: z.string(),
  display_text: z.string().optional(),
  account_name: z.string().optional(),
  account_number: z.string(),
  bank: z.object({ name: z.string(), id: z.number().optional(), slug: z.string().optional() }),
  account_expires_at: z.string().nullable().optional(),
  amount: koboInt.optional(),
});

export const CheckoutInitData = z.object({
  authorization_url: z.string().url(),
  access_code: z.string().optional(),
  reference: z.string(),
});

export const TransactionVerifyData = z.object({
  reference: z.string(),
  status: z.string(),
  amount: koboInt,
  amount_paid: koboInt.nullable().optional(),
  fees: koboInt.nullable().optional(),
  gateway_response: z.string().nullable().optional(),
  message: z.string().nullable().optional(),
});

export const TransferRecipientData = z.object({
  recipient_code: z.string(),
  name: z.string().optional(),
});

export const TransferData = z.object({
  reference: z.string(),
  transfer_code: z.string().optional(),
  status: z.string(),
  amount: koboInt.optional(),
  fee: koboInt.nullable().optional(),
  message: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
});

export const RefundData = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  status: z.string(),
  amount: koboInt.optional(),
  transaction_reference: z.string().optional(),
});

export const BalanceItem = z.object({
  currency: z.string(),
  balance: koboInt,
});

export const BalanceList = z.array(BalanceItem);

export const BankItem = z.object({
  name: z.string(),
  code: z.string(),
  active: z.boolean().optional(),
});

export const BankList = z.array(BankItem);

export const AccountResolveData = z.object({
  account_number: z.string(),
  account_name: z.string(),
  bank_id: z.number().optional(),
});

export const PaystackWebhookPayload = z.object({
  event: z.string(),
  data: z
    .object({
      reference: z.string().optional(),
      transaction_reference: z.string().optional(),
      id: z.union([z.number(), z.string()]).optional(),
      status: z.string().optional(),
      amount: koboInt.optional(),
    })
    .passthrough(),
});
