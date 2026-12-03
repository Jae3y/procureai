import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { PaystackClient, setPaystackClientForTests } from "@/lib/paystack/client";

/**
 * Stateful local Paystack HTTP double for contract tests (mirrors tests/kora-double/server.ts).
 * Uses Paystack's exact JSON envelope (`{ status, message, data }`) and integer kobo amounts.
 */

type Fault = { status?: number; delayMs?: number };

type ChargeRecord = {
  reference: string;
  amountKobo: bigint;
  paidKobo: bigint;
  status: "send_bank_transfer" | "pending" | "success" | "failed";
  accountNumber: string;
  accountName: string;
};

type TransferRecord = {
  reference: string;
  amountKobo: bigint;
  status: "success" | "failed" | "pending";
};

type RefundRecord = {
  reference: string;
  paymentReference: string;
  amountKobo: bigint;
  status: "processed" | "pending" | "failed";
};

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export class PaystackDouble {
  private server: Server | null = null;
  private url = "";
  private charges = new Map<string, ChargeRecord>();
  private transfers = new Map<string, TransferRecord>();
  private refunds = new Map<string, RefundRecord>();
  private faults = new Map<string, Fault[]>();
  private seq = 1;
  balanceKobo = 500_000_000_00n;

  get baseUrl(): string {
    return this.url;
  }

  reset(): void {
    this.charges.clear();
    this.transfers.clear();
    this.faults.clear();
    this.refunds.clear();
    this.seq = 1;
    this.balanceKobo = 500_000_000_00n;
  }

  next(routeKey: string, fault: Fault): void {
    const q = this.faults.get(routeKey) ?? [];
    q.push(fault);
    this.faults.set(routeKey, q);
  }

  pay(reference: string, kobo: bigint): void {
    const c = this.charges.get(reference);
    if (!c) throw new Error(`PaystackDouble.pay: unknown charge ${reference}`);
    c.paidKobo += kobo;
    c.status = c.paidKobo >= c.amountKobo ? "success" : "pending";
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      void this.handle(req, res);
    });
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    const addr = this.server.address() as AddressInfo;
    this.url = `http://127.0.0.1:${addr.port}`;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve, reject) => this.server!.close((err) => (err ? reject(err) : resolve())));
    this.server = null;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = req.method ?? "GET";
    const parsedUrl = new URL(req.url ?? "/", this.url);
    const pathname = parsedUrl.pathname;
    const faultKey = `${method} ${pathname}`;
    const fault = this.faults.get(faultKey)?.shift();
    if (fault?.delayMs) await new Promise((r) => setTimeout(r, fault.delayMs));
    if (fault?.status) {
      send(res, fault.status, { status: false, message: `Injected HTTP ${fault.status}` });
      return;
    }

    const rawBody = method === "POST" ? await readBody(req) : "";
    const body = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};

    if (method === "POST" && pathname === "/charge") {
      const reference = String(body.reference ?? "");
      if (this.charges.has(reference)) {
        send(res, 400, { status: false, message: "Duplicate Transaction Reference" });
        return;
      }
      const amountKobo = BigInt(String(body.amount ?? "0"));
      const accountNumber = String(7000000000 + this.seq++);
      const record: ChargeRecord = {
        reference,
        amountKobo,
        paidKobo: 0n,
        status: "send_bank_transfer",
        accountNumber,
        accountName: "ProcureAI / Paystack Checkout",
      };
      this.charges.set(reference, record);
      send(res, 200, {
        status: true,
        message: "Charge attempted",
        data: {
          reference,
          status: record.status,
          account_number: record.accountNumber,
          account_name: record.accountName,
          bank: { name: "Wema Bank", slug: "wema-bank" },
          account_expires_at: new Date(Date.now() + 7200_000).toISOString(),
          amount: Number(amountKobo),
        },
      });
      return;
    }

    if (method === "GET" && pathname.startsWith("/transaction/verify/")) {
      const reference = decodeURIComponent(pathname.slice("/transaction/verify/".length));
      const c = this.charges.get(reference);
      if (!c) {
        send(res, 404, { status: false, message: "Transaction reference not found" });
        return;
      }
      send(res, 200, {
        status: true,
        message: "Verification successful",
        data: {
          reference: c.reference,
          status: c.status,
          amount: Number(c.status === "success" ? c.paidKobo : c.amountKobo),
          amount_paid: Number(c.paidKobo),
          fees: 10000,
          gateway_response: c.status === "success" ? "Approved" : "Pending bank transfer",
        },
      });
      return;
    }

    if (method === "POST" && pathname === "/transferrecipient") {
      const accountNumber = String(body.account_number ?? "");
      const bankCode = String(body.bank_code ?? "");
      send(res, 201, {
        status: true,
        message: "Transfer recipient created successfully",
        data: { recipient_code: `RCP_${bankCode}_${accountNumber.slice(-4)}`, name: String(body.name ?? "Vendor") },
      });
      return;
    }

    if (method === "POST" && pathname === "/transfer") {
      const reference = String(body.reference ?? "");
      if (this.transfers.has(reference)) {
        send(res, 400, { status: false, message: "Duplicate transfer reference" });
        return;
      }
      const amountKobo = BigInt(String(body.amount ?? "0"));
      if (amountKobo > this.balanceKobo) {
        send(res, 400, { status: false, message: "Your balance is not enough to fulfil this request" });
        return;
      }
      this.balanceKobo -= amountKobo;
      const rec: TransferRecord = { reference, amountKobo, status: "success" };
      this.transfers.set(reference, rec);
      send(res, 200, {
        status: true,
        message: "Transfer has been queued",
        data: { reference, transfer_code: `TRF_${this.seq++}`, status: rec.status, amount: Number(amountKobo), fee: 5000 },
      });
      return;
    }

    if (method === "GET" && pathname.startsWith("/transfer/verify/")) {
      const reference = decodeURIComponent(pathname.slice("/transfer/verify/".length));
      const t = this.transfers.get(reference);
      if (!t) {
        send(res, 404, { status: false, message: "Transfer not found" });
        return;
      }
      send(res, 200, {
        status: true,
        message: "Transfer retrieved",
        data: { reference: t.reference, status: t.status, amount: Number(t.amountKobo), fee: 5000 },
      });
      return;
    }

    if (method === "POST" && pathname === "/refund") {
      const paymentReference = String(body.transaction ?? "");
      const amountKobo = BigInt(String(body.amount ?? "0"));
      const note = String(body.merchant_note ?? "");
      const refFromNote = note.split(":")[0]?.trim() || `RF_${this.seq++}`;
      const rec: RefundRecord = { reference: refFromNote, paymentReference, amountKobo, status: "processed" };
      this.refunds.set(refFromNote, rec);
      send(res, 200, {
        status: true,
        message: "Refund has been queued for processing",
        data: { id: refFromNote, status: rec.status, amount: Number(amountKobo), transaction_reference: paymentReference },
      });
      return;
    }

    if (method === "GET" && pathname.startsWith("/refund/")) {
      const reference = decodeURIComponent(pathname.slice("/refund/".length));
      const r = this.refunds.get(reference);
      if (!r) {
        send(res, 404, { status: false, message: "Refund not found" });
        return;
      }
      send(res, 200, {
        status: true,
        message: "Refund retrieved",
        data: { id: r.reference, status: r.status, amount: Number(r.amountKobo), transaction_reference: r.paymentReference },
      });
      return;
    }

    if (method === "GET" && pathname === "/balance") {
      send(res, 200, { status: true, message: "Balances retrieved", data: [{ currency: "NGN", balance: Number(this.balanceKobo) }] });
      return;
    }

    if (method === "GET" && pathname === "/bank") {
      send(res, 200, {
        status: true,
        message: "Banks retrieved",
        data: [
          { name: "Guaranty Trust Bank", code: "058", active: true },
          { name: "Access Bank", code: "044", active: true },
          { name: "Wema Bank", code: "035", active: true },
        ],
      });
      return;
    }

    if (method === "GET" && pathname === "/bank/resolve") {
      const accountNumber = parsedUrl.searchParams.get("account_number") ?? "";
      const bankCode = parsedUrl.searchParams.get("bank_code") ?? "";
      if (accountNumber === "0123456789" && bankCode === "058") {
        send(res, 200, { status: true, message: "Account number resolved", data: { account_number: accountNumber, account_name: "MICHAEL JOHN DOE", bank_id: 9 } });
        return;
      }
      send(res, 422, { status: false, message: "Could not resolve account name." });
      return;
    }

    send(res, 404, { status: false, message: `Unhandled route: ${method} ${pathname}` });
  }
}

export function usePaystackDouble(opts: { timeoutMs?: number } = {}): PaystackDouble {
  const dbl = new PaystackDouble();
  beforeAll(async () => {
    await dbl.start();
    setPaystackClientForTests(
      new PaystackClient({
        baseUrl: dbl.baseUrl,
        secretKey: "sk_test_paystack_double_000000",
        simulateIdentity: true,
        timeoutMs: opts.timeoutMs ?? 500,
        sleep: async () => undefined,
      }),
    );
  });
  beforeEach(() => dbl.reset());
  afterAll(async () => {
    setPaystackClientForTests(undefined);
    await dbl.stop();
  });
  return dbl;
}
