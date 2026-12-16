import { SIMULATED_NOTE } from "@/lib/domain/payouts";
import { isSandboxTestCompany, KORA_SANDBOX_TEST_COMPANY } from "@/lib/kora/limits";
import { moneySummary } from "./money-summary";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/domain/errors";
import { latestVerifications } from "@/lib/domain/recommend";
import { env } from "@/lib/env";
import { signRecordId } from "@/lib/crypto";
import { formatNaira } from "@/lib/money";
import { dayRange, itemPhrase, lagosDay, longOrderRef } from "./format";
import { splitSentences } from "./request-view";

/**
 * The shareable purchase record. Public behind a signed id. Every money line carries the payment
 * reference it came from, and the closing stamp only claims what is true: "SIGNED AND VERIFIED" when
 * every money movement was confirmed by a signature-verified webhook, "CONFIRMED" when some were
 * confirmed by querying the payment provider instead.
 */

export type RecordView = {
  ref: string;
  title: string;
  dates: string;
  buyer: string;
  request: string;
  quotes: Array<{ label: string; name: string; each: string; status: "Not verified" | "Chosen" | "Verified" | "Not checked"; struck: boolean }>;
  why: string[];
  checks: Array<{ text: string; ref: string; tone: "green" | "red" }>;
  /** Explains the checks when the registry answered with Kora's test company; null on real lookups. */
  checksNote: string | null;
  money: Array<{ label: string; amount: string; ref: string; tone: "green" | "red" | "ink" }>;
  unaccounted: string;
  heldForRefund: string | null;
  complete: boolean;
  stamp: string | null;
  shareUrl: string;
  simulatedIdentity: boolean;
  sandboxRoute: string | null;
  statusLine: string;
  /** How many buyer–vendor messages the order's thread holds (the text stays between the two parties). */
  messages: { count: number; line: string };
};

export async function buildRecordView(orderId: string): Promise<RecordView> {
  const order = await db().order.findUnique({
    where: { id: orderId },
    include: {
      request: { include: { buyer: true, vendors: { include: { quote: true }, orderBy: { label: "asc" } }, recommendations: { orderBy: { createdAt: "desc" }, take: 1 } } },
      payIns: { orderBy: { sequence: "asc" } },
      payouts: { orderBy: { createdAt: "asc" } },
      refunds: true,
      ledger: true,
      events: true,
      _count: { select: { messages: true } },
    },
  });
  if (!order) throw new NotFoundError("Record");
  const request = order.request;
  const latest = await latestVerifications(request.vendors.map((v) => v.id));
  const rec = request.recommendations[0];

  const quotes = request.vendors
    .filter((v) => v.quote)
    .sort((a, b) => {
      const x = a.quote?.totalKobo ?? 0n;
      const y = b.quote?.totalKobo ?? 0n;
      return x < y ? -1 : x > y ? 1 : 0;
    })
    .map((v) => {
      const ver = latest.get(v.id);
      const chosen = v.id === order.vendorId;
      const status = chosen ? "Chosen" : !ver ? "Not checked" : ver.verdict === "VERIFIED" ? "Verified" : "Not verified";
      return {
        label: v.label.replace("Vendor ", ""),
        name: v.name ?? v.label,
        each: v.quote?.unitPriceKobo != null ? formatNaira(v.quote.unitPriceKobo) : "—",
        status: status as RecordView["quotes"][number]["status"],
        struck: status === "Not verified",
      };
    });

  const checks: RecordView["checks"] = [];
  let usedTestCompany = false;
  for (const v of request.vendors) {
    const ver = latest.get(v.id);
    if (!ver) continue;
    if (ver.verdict === "VERIFIED" && ver.matchMethod === "ACCOUNT_OWNER") {
      checks.push({ text: `${v.label.replace("Vendor ", "")} · ${v.name ?? v.label} · bank-verified seller`, ref: ver.accountReference ?? "", tone: "green" });
      if (v.id === order.vendorId) checks.push({ text: "The bank confirmed the payout account is in the seller's own name", ref: ver.accountReference ?? "", tone: "green" });
    } else if (ver.verdict === "VERIFIED") {
      const status = ver.companyStatus ? ver.companyStatus.charAt(0) + ver.companyStatus.slice(1).toLowerCase() : "";
      // The test registry answers every passing lookup with its one company, so name the vendor the buyer saw.
      const testCompany = isSandboxTestCompany(ver.rcNumber);
      usedTestCompany ||= testCompany;
      const who = testCompany ? `${v.name ?? v.label} · Kora test company ${ver.rcNumber}` : `${ver.registeredName ?? v.name ?? v.label} · ${ver.rcNumber}`;
      checks.push({ text: `${v.label.replace("Vendor ", "")} · ${who} · ${status}`, ref: ver.cacReference ?? "", tone: "green" });
      if (v.id === order.vendorId) {
        checks.push({
          text: ver.matchMethod === "COMPANY" ? "Payout account is in the company's name" : "Payout account owner is a director",
          ref: ver.accountReference ?? "",
          tone: "green",
        });
      }
    } else {
      checks.push({ text: `${v.label.replace("Vendor ", "")} · ${v.name ?? v.label} · ${ver.failureReason ?? "not verified"}`, ref: ver.cacReference ?? ver.rcNumber, tone: "red" });
    }
  }

  const money: RecordView["money"] = [];
  // A non-breaking space keeps "16 December" together when a narrow money row wraps.
  const day = (d: Date) => lagosDay(d).replaceAll(" ", "\u00a0");
  for (const p of order.payIns.filter((x) => x.status === "SUCCESS")) {
    money.push({ label: `Paid in · ${day(p.creditedAt ?? p.createdAt)}`, amount: formatNaira(p.amountAcceptedKobo), ref: p.reference, tone: "green" });
  }
  for (const p of order.payouts) {
    const partsInStage = new Set(order.payouts.filter((x) => x.stage === p.stage).map((x) => x.part)).size;
    const stage = `${p.stage === "STAGE_1" ? "Stage 1" : "Stage 2"}${partsInStage > 1 ? ` (part ${p.part} of ${partsInStage})` : ""}`;
    if (p.status === "SUCCESS") money.push({ label: `${stage} to vendor · ${day(p.resolvedAt ?? p.createdAt)}`, amount: formatNaira(p.amountKobo), ref: p.reference, tone: "green" });
    if (p.status === "FAILED") money.push({ label: `${stage} attempt failed, nothing sent`, amount: formatNaira(p.amountKobo), ref: p.reference, tone: "red" });
  }
  for (const r of order.refunds.filter((x) => x.status === "SUCCESS")) {
    money.push({ label: `Refunded to buyer · ${day(r.resolvedAt ?? r.createdAt)}`, amount: formatNaira(r.amountKobo), ref: r.reference, tone: "ink" });
  }

  const { held, fees, unaccounted } = moneySummary(order);
  if (fees > 0n) money.push({ label: "ProcureAI fees", amount: formatNaira(fees), ref: `FEE-${order.id}`, tone: "ink" });
  const excess = order.amountAcceptedKobo > order.amountKobo ? order.amountAcceptedKobo - order.amountKobo : 0n;
  if (held > 0n && order.status !== "COMPLETE") {
    money.push({ label: "Still held", amount: formatNaira(held), ref: "", tone: "ink" });
  }

  const complete = order.status === "COMPLETE";
  const moneyEvents = order.events.filter((ev) => ev.kind === "kora" && ["charge.success", "transfer.success", "refund.success"].includes(ev.title));
  const allSigned = moneyEvents.length > 0 && moneyEvents.every((ev) => ev.signature === "VERIFIED");
  const simulated = moneyEvents.some((ev) => ev.detail?.includes(SIMULATED_NOTE));
  const end = order.payouts.at(-1)?.resolvedAt ?? order.updatedAt;
  const routeNote = order.payouts.find((p) => p.route === "SANDBOX_TEST_ACCOUNT");

  return {
    ref: longOrderRef(order.number, order.createdAt),
    title: itemPhrase(request.quantity, request.item),
    dates: dayRange(request.createdAt, end),
    buyer: request.buyer.name,
    request: request.rawText,
    quotes,
    why: rec ? splitSentences(rec.reasoning) : [],
    checks,
    checksNote: usedTestCompany
      ? `Sandbox: Kora's test registry has only one company, ${KORA_SANDBOX_TEST_COMPANY.name} (${KORA_SANDBOX_TEST_COMPANY.rcNumber}). Vendors that show that number were checked against the test company, not a registration of their own.`
      : null,
    money,
    unaccounted: formatNaira(unaccounted),
    heldForRefund: excess > 0n ? formatNaira(excess) : null,
    complete,
    stamp: complete ? (simulated ? "COMPLETE · TEST MODE, NO REAL MONEY MOVED" : allSigned ? "COMPLETE · EVERY REFERENCE SIGNED AND VERIFIED" : "COMPLETE · EVERY REFERENCE CONFIRMED") : null,
    shareUrl: `${env().APP_BASE_URL.replace(/\/+$/, "")}/r/${signRecordId(order.id)}`,
    simulatedIdentity: (await db().vendorVerification.count({ where: { vendorId: { in: request.vendors.map((v) => v.id) }, simulated: true } })) > 0,
    sandboxRoute: routeNote ? `${routeNote.destinationBankCode}/${routeNote.destinationAccount}` : null,
    statusLine: complete ? "Complete" : order.status === "REFUNDED" ? "Refunded" : `In progress · ${order.status.toLowerCase().replace(/_/g, " ")}`,
    messages: {
      count: order._count.messages,
      line: order._count.messages === 0 ? "No messages between buyer and vendor." : `${order._count.messages} message${order._count.messages === 1 ? "" : "s"} between buyer and vendor.`,
    },
  };
}
