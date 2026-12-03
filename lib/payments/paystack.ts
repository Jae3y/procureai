import { env } from "@/lib/env";
import { CacData } from "@/lib/kora/schemas";
import { simulatedIdentityResponse } from "@/lib/kora/simulated-identity";
import { paystack } from "@/lib/paystack/client";
import { PaystackError } from "@/lib/paystack/errors";
import type { MoneyMovementStatus, PaymentProvider } from "./provider";

/**
 * Paystack behind the PaymentProvider contract. Serves as a drop-in backup money rail:
 * switch PAYMENT_PROVIDER=paystack (with PAYSTACK_SECRET_KEY set) to route new orders through Paystack,
 * while existing Kora orders continue to reconcile and refund through Kora.
 */

const PAYSTACK_MIN_PAYOUT_KOBO = 10_000n; // ₦100

function transferStatus(status: string): MoneyMovementStatus {
  const s = status.toLowerCase();
  if (s === "success") return "success";
  if (s === "failed" || s === "reversed") return "failed";
  return "processing";
}

function refundStatus(status: string): MoneyMovementStatus {
  const s = status.toLowerCase();
  if (s === "processed" || s === "success") return "success";
  if (s === "failed") return "failed";
  return "processing";
}

export const paystackProvider: PaymentProvider = {
  id: "paystack",
  name: "Paystack",
  get isTestMode() {
    return paystack().isTestMode;
  },
  get isLiveSandbox() {
    return paystack().isLiveSandbox;
  },
  get identitySimulated() {
    return paystack().identitySimulated;
  },
  get limits() {
    const e = env();
    return {
      maxChargeKobo: BigInt(e.PAYSTACK_MAX_CHARGE_NAIRA) * 100n,
      minPayoutKobo: PAYSTACK_MIN_PAYOUT_KOBO,
      maxPayoutKobo: BigInt(e.PAYSTACK_MAX_PAYOUT_NAIRA) * 100n,
      minRefundKobo: 10_000n,
    };
  },

  async openTransferAccount(i) {
    const r = await paystack().createBankTransferCharge({
      reference: i.reference,
      amountKobo: i.amountKobo,
      customer: i.customer,
      accountName: i.accountName,
      narration: i.narration,
      metadata: i.metadata,
    });
    return {
      raw: r.raw,
      data: {
        expectedKobo: r.data.amount ?? i.amountKobo,
        feeKobo: null,
        accountNumber: r.data.account_number,
        accountName: r.data.account_name ?? i.accountName,
        bankName: r.data.bank.name,
        expiresAt: r.data.account_expires_at ? new Date(r.data.account_expires_at) : null,
      },
    };
  },

  async openCheckout(i) {
    const r = await paystack().initializeCheckout({
      reference: i.reference,
      amountKobo: i.amountKobo,
      customer: i.customer,
      narration: i.narration,
      redirectUrl: i.redirectUrl,
      metadata: i.metadata,
    });
    return { raw: r.raw, data: { checkoutUrl: r.data.authorization_url } };
  },

  async queryCharge(reference) {
    const q = await paystack().verifyTransaction(reference);
    const d = q.data;
    const settled = d.status === "success";
    const paidKobo = settled ? d.amount : (d.amount_paid ?? 0n);
    const acceptedKobo = settled ? d.amount : d.amount_paid != null && d.amount_paid > 0n ? d.amount_paid : null;
    return {
      raw: q.raw,
      data: {
        status: d.status,
        amountKobo: d.amount,
        paidKobo,
        acceptedKobo,
        feeKobo: d.fees ?? null,
        paymentEvent: settled ? "charge.success" : null,
        message: d.gateway_response ?? d.message ?? null,
      },
    };
  },

  async sendPayout(i) {
    const recipient = await paystack().createTransferRecipient({
      name: i.recipient.name,
      bankCode: i.bankCode,
      accountNumber: i.accountNumber,
    });
    const r = await paystack().initiateTransfer({
      reference: i.reference,
      amountKobo: i.amountKobo,
      recipientCode: recipient.data.recipient_code,
      reason: i.narration,
    });
    return {
      raw: r.raw,
      data: {
        status: transferStatus(r.data.status),
        message: r.data.message ?? r.data.reason ?? null,
        feeKobo: r.data.fee ?? null,
      },
    };
  },

  async queryPayout(reference) {
    const q = await paystack().verifyTransfer(reference);
    return {
      raw: q.raw,
      data: {
        status: transferStatus(q.data.status),
        message: q.data.message ?? q.data.reason ?? null,
        feeKobo: q.data.fee ?? null,
      },
    };
  },

  async refund(i) {
    const r = await paystack().initiateRefund(i);
    return { raw: r.raw, data: { status: refundStatus(r.data.status) } };
  },

  async queryRefund(reference) {
    const q = await paystack().queryRefund(reference);
    return { raw: q.raw, data: { status: refundStatus(q.data.status) } };
  },

  async balance() {
    const b = await paystack().getBalances();
    const ngn = b.data.find((x) => x.currency.toUpperCase() === "NGN");
    return { availableKobo: ngn?.balance ?? 0n, pendingKobo: 0n };
  },

  async banks() {
    return paystack().getBanks();
  },

  async verifyBusiness(i) {
    if (paystack().identitySimulated) {
      const sim = await simulatedIdentityResponse("cac", i.rcNumber.trim().toUpperCase());
      const body = sim.body as { status?: boolean; data?: unknown };
      if (sim.httpStatus >= 400 || !body?.status) {
        throw new PaystackError("not_found", true, `Business registration ${i.rcNumber} was not found`, {
          endpoint: "verifyBusiness:simulated",
          httpStatus: sim.httpStatus,
          body: sim.body,
        });
      }
      const d = CacData.parse(body.data);
      return {
        raw: sim.body,
        data: { reference: d.reference, name: d.name, companyStatus: d.company_status ?? null, keyPersonnel: d.key_personnel },
      };
    }
    throw new PaystackError("access", true, "Paystack does not provide CAC business lookup; verify sellers by bank account or pair with a CAC identity provider.", {
      endpoint: "verifyBusiness",
      httpStatus: 403,
    });
  },

  async verifyBankAccount(i) {
    const r = await paystack().resolveBankAccount({ accountNumber: i.accountNumber, bankCode: i.bankCode });
    return {
      raw: r.raw,
      data: {
        reference: `PS-BA-${i.bankCode}-${i.accountNumber.slice(-4)}`,
        accountName: r.data.account_name,
      },
    };
  },
};
