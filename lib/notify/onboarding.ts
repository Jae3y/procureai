import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { FOUNDING_VENDOR_LIMIT, foundingSpotsTaken } from "@/lib/founding";
import type { Account } from "@/lib/generated/prisma/client";
import type { EmailContent } from "./email-template";

/**
 * Onboarding emails: three per person, written to read like a note from the team, not a campaign.
 *
 *   welcome  right after sign-up (service email): the one thing to do first.
 *   nudge    about 2 days later, ONLY if that first thing hasn't happened yet. Sent once, and it says so.
 *   tips     about 5 days later: one useful how-to. Only to people who ticked "news and tips" at sign-up,
 *            because that box (and the privacy policy) promise tips go to nobody else.
 *
 * Buyers and vendors get different words. The first thing to do:
 *   buyer   post a request (any real, non-demo Request).
 *   vendor  register the business (a VendorContact with registeredAt), then list one product (a Listing).
 *           Registration already collects the bank account and CAC number or owner name, so a listing is
 *           what's left before buyers browsing the marketplace can find them.
 *
 * Copy rules (Growth Engine WRITING.md): plain, specific, one idea, one link, no em dashes, and only true
 * claims. Payments are in Kora's test mode, so every email that mentions paying says no real money moves yet.
 * Never "escrow", "guaranteed delivery", "insured" or "hold funds".
 *
 * Everything here is gated by LIFECYCLE_EMAILS=true; lib/notify/lifecycle.ts does the sending and recording.
 */

export const ONBOARDING_KINDS = ["onboard_welcome", "onboard_nudge", "onboard_tips"] as const;
export type OnboardingKind = (typeof ONBOARDING_KINDS)[number];
export type OnboardingDraft = { kind: OnboardingKind; ref: string; subject: string; content: EmailContent };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A late welcome (the at-sign-up send failed) is still sent by the daily pass within this window. */
export const WELCOME_WINDOW_MS = 2 * DAY;
/** Nudge: from 2 days after sign-up; given up after 4 so nobody gets a "couple of days ago" note a week late. */
export const NUDGE_FROM_MS = 2 * DAY;
export const NUDGE_UNTIL_MS = 4 * DAY;
export const TIPS_FROM_MS = 5 * DAY;
export const TIPS_UNTIL_MS = 8 * DAY;

/** True while the provider that takes new payments is on a test key. Kora is the default; Paystack when PAYMENT_PROVIDER=paystack. */
function paymentsInTestMode(): boolean {
  const e = env();
  return e.PAYMENT_PROVIDER === "paystack" ? (e.PAYSTACK_SECRET_KEY ?? "").startsWith("sk_test_") : e.koraMode === "test";
}

export function onboardingOn(): boolean {
  const e = env();
  return e.LIFECYCLE_EMAILS && Boolean(e.RESEND_API_KEY);
}

export type Audience = "buyer" | "vendor";

/** Everything the words depend on, loaded once per person. */
export type OnboardingContext = {
  account: Pick<Account, "id" | "name" | "signupMethod" | "intent">;
  audience: Audience;
  /** The registered business, for vendors who have one. */
  business: { name: string; foundingNumber: number | null; ownerName: string | null } | null;
  activated: boolean;
  foundingSpotsLeft: number;
  testMode: boolean;
  base: string;
};

// ---------------------------------------------------------------------------------------------------
// Who is who
// ---------------------------------------------------------------------------------------------------

export async function onboardingContext(account: Account): Promise<OnboardingContext> {
  const e = env();
  const contact = account.vendorContactId
    ? await db().vendorContact.findFirst({ where: { id: account.vendorContactId, registeredAt: { not: null }, isDemo: false } })
    : null;
  const audience: Audience = contact || account.intent === "SELL" ? "vendor" : "buyer";
  let activated: boolean;
  if (audience === "buyer") {
    activated = (await db().request.count({ where: { buyerId: account.buyerId, isDemo: false } })) > 0;
  } else {
    activated = contact ? (await db().listing.count({ where: { contactId: contact.id } })) > 0 : false;
  }
  const foundingSpotsLeft = audience === "vendor" && !contact ? Math.max(0, FOUNDING_VENDOR_LIMIT - (await foundingSpotsTaken())) : 0;
  return {
    account,
    audience,
    business: contact ? { name: contact.businessName, foundingNumber: contact.foundingNumber, ownerName: contact.ownerName } : null,
    activated,
    foundingSpotsLeft,
    testMode: paymentsInTestMode(),
    base: e.APP_BASE_URL,
  };
}

// ---------------------------------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------------------------------

/**
 * "Hi Ada," for a person. An account opened by the vendor form is named after the business ("Bright Prints Ltd"),
 * so there we use the owner's first name when we have it, and a plain "Hello," when we don't.
 */
export function greeting(c: Pick<OnboardingContext, "account" | "business">): string {
  const source = c.account.signupMethod === "vendor" ? (c.business?.ownerName ?? "") : c.account.name;
  const first = source.trim().split(/\s+/)[0];
  return first ? `Hi ${first},` : "Hello,";
}

function firstNameOnly(c: Pick<OnboardingContext, "account" | "business">): string | null {
  const g = greeting(c);
  return g === "Hello," ? null : g.slice(3, -1);
}

/** Always from the team, never from one person. */
const TEAM_SIGNOFF = "The ProcureAI team";
const TEST_MODE_NOTE = "One honest note: payments on ProcureAI are still in test mode, so you can try the whole thing, but no real money moves yet.";

export function welcomeDraft(c: OnboardingContext): OnboardingDraft {
  const name = firstNameOnly(c);
  if (c.audience === "buyer") {
    return {
      kind: "onboard_welcome",
      ref: "",
      subject: name ? `glad you're here, ${name}` : "glad you're here",
      content: {
        heading: "Welcome to ProcureAI",
        signoff: TEAM_SIGNOFF,
        paragraphs: [
          greeting(c),
          "Thank you for joining us. If you've ever bought for an event, a class or an office, you know how it goes: a dozen WhatsApp chats, prices you can't compare, and a quiet worry about whether the supplier will come through.",
          "Here is what we do about that. Every seller is checked against CAC records, or against the name on their bank account if they have no CAC number, before you can pay them. Their quotes sit side by side on one page. And you pay in two stages: the seller gets a first part to start work, and the rest is paid when you confirm delivery. It's free to use while we launch.",
          "To start, tell us what you need in one sentence, the way you'd say it to a supplier. Something like: 60 white polo shirts with our logo, delivered to Yaba by next Friday, budget ₦300,000. We ask sellers who stock it for their price.",
          ...(c.account.intent === "BOTH" ? [`You said you'd like to sell too. Registering your business is free: ${c.base}/vendors/join`] : []),
          ...(c.testMode ? [TEST_MODE_NOTE] : []),
          "We're glad you're here.",
        ],
        button: { label: "Write your request", url: `${c.base}/buy` },
      },
    };
  }
  if (c.business) {
    const founding = c.business.foundingNumber;
    return {
      kind: "onboard_welcome",
      ref: "",
      subject: founding ? `you're Founding Vendor #${founding}, welcome` : `welcome to ProcureAI, ${c.business.name}`,
      content: {
        heading: founding ? `Founding Vendor #${founding}` : "Welcome to ProcureAI",
        signoff: TEAM_SIGNOFF,
        paragraphs: [
          greeting(c),
          `Thank you for registering ${c.business.name}. Putting your business on a new platform is a real decision, and we don't take it lightly.`,
          ...(founding
            ? [`You're one of the first ${FOUNDING_VENDOR_LIMIT} businesses on ProcureAI. Your Founding Vendor badge stays on your profile for good, and you pay no seller fees in your first 6 months after registering.`]
            : []),
          "From day one you have a verified public link and QR code to put in your bio and your chats, and nobody can pay to rank above you. When a buyer picks you and their payment is confirmed, 30% goes to your business account straight away so you can buy materials (10% on your first 3 orders). The rest follows when delivery is confirmed.",
          "The next step is to add one product with a clear photo and a price, so buyers browsing the marketplace can find you. Listing is free and takes a few minutes.",
          ...(c.testMode ? ["Payments are still in test mode, so no real money moves yet. Having a product up now means you're ready when that changes."] : []),
          "We're glad you're here.",
        ],
        button: { label: "Add your first product", url: `${c.base}/vendor` },
      },
    };
  }
  return {
    kind: "onboard_welcome",
    ref: "",
    subject: name ? `glad you're here, ${name}` : "glad you're here",
    content: {
      heading: "Welcome to ProcureAI",
      signoff: TEAM_SIGNOFF,
      paragraphs: [
        greeting(c),
        "Thank you for choosing to sell on ProcureAI. Registering your business is free and takes a few minutes: your business name, what you sell, and the bank account you want to be paid into. We check it against CAC records, or against the name on your bank account if you don't have a CAC number.",
        "Once you're in, you get a verified public link and QR code to share, buyers' requests that match what you sell, and a fair ranking where nobody can pay to appear above you.",
        ...(c.foundingSpotsLeft > 0 ? [`The first ${FOUNDING_VENDOR_LIMIT} businesses to register also get a permanent Founding Vendor badge and no seller fees in their first 6 months after registering. Spots are limited and going to the first to register.`] : []),
        ...(c.testMode ? ["Payments are still in test mode, so no real money moves yet. Registering now means you're ready when that changes."] : []),
        "We'd love to have you.",
      ],
      button: { label: "Register your business", url: `${c.base}/vendors/join` },
    },
  };
}

export function nudgeDraft(c: OnboardingContext): OnboardingDraft {
  if (c.audience === "buyer") {
    return {
      kind: "onboard_nudge",
      ref: "",
      subject: "still looking for a supplier?",
      content: {
        heading: "Still looking for a supplier?",
        signoff: TEAM_SIGNOFF,
        paragraphs: [
          greeting(c),
          "You opened a ProcureAI account a couple of days ago but haven't asked for quotes yet.",
          "If you're buying for an event or for your class, the slow part is usually finding a few sellers to compare. That's the part we do. Write one sentence with the item, how many, where and by when, and we ask sellers who stock it.",
          "If you don't need anything right now, that's fine. This is the only reminder we'll send about it.",
        ],
        button: { label: "Ask for quotes", url: `${c.base}/buy` },
      },
    };
  }
  if (c.business) {
    return {
      kind: "onboard_nudge",
      ref: "",
      subject: `${c.business.name} has no products on ProcureAI yet`,
      content: {
        heading: "Buyers can't find you without a product",
        signoff: TEAM_SIGNOFF,
        paragraphs: [
          greeting(c),
          `${c.business.name} is registered on ProcureAI, but nothing is listed yet, so buyers browsing the marketplace won't come across you.`,
          "One product is enough to start. Pick the thing you sell most, take the photo in good light, and put a price on it. If the price changes a lot, you can list it as price on request.",
          "This is the only reminder we'll send about it.",
        ],
        button: { label: "Add a product", url: `${c.base}/vendor` },
      },
    };
  }
  return {
    kind: "onboard_nudge",
    ref: "",
    subject: "finish registering your business",
    content: {
      heading: "One form between you and quote requests",
      signoff: TEAM_SIGNOFF,
        paragraphs: [
        greeting(c),
        "You signed up to sell on ProcureAI but haven't registered your business yet. Until you do, buyers' requests can't reach you.",
        ...(c.foundingSpotsLeft > 0 ? [`The Founding Vendor badges are still going. They go to the first ${FOUNDING_VENDOR_LIMIT} businesses that register, and they're permanent.`] : []),
        "This is the only reminder we'll send about it.",
      ],
      button: { label: "Register your business", url: `${c.base}/vendors/join` },
    },
  };
}

export function tipsDraft(c: OnboardingContext): OnboardingDraft {
  if (c.audience === "buyer") {
    return {
      kind: "onboard_tips",
      ref: "",
      subject: "before you pick a quote",
      content: {
        heading: "The cheapest unit price isn't always the cheapest order",
        signoff: TEAM_SIGNOFF,
        paragraphs: [
          greeting(c),
          "A short one on choosing between quotes.",
          "Compare the total, not the unit price. For 30 shirts, ₦4,500 each plus ₦15,000 delivery comes to ₦150,000. ₦4,800 each with free delivery comes to ₦144,000.",
          "Then check two things against your plan: the date the seller says it will be ready, and the quantity they can actually supply. A quote for 40 when you need 60 doesn't solve your problem, however good the price.",
          "When you pay, the seller doesn't get everything upfront. They get a first part so they can start (30%, or 10% for a seller new to ProcureAI) and the rest only after you enter the delivery code. So count the goods before you share that code.",
          ...(c.testMode ? ["Payments are still in test mode, so you can walk through all of this today, but no real money moves yet."] : []),
        ],
        button: { label: "Ask for quotes", url: `${c.base}/buy` },
      },
    };
  }
  return {
    kind: "onboard_tips",
    ref: "",
    subject: "getting your first order on ProcureAI",
    content: {
      heading: "Getting your first order",
      signoff: TEAM_SIGNOFF,
        paragraphs: [
        greeting(c),
        "A short one on getting that first order.",
        "When a buyer posts a request, we match it to sellers using the words in \"what you sell\" on your profile. If a buyer types polo shirts and your profile only says fashion, you may not be asked. Use the words your customers use, like polo shirts, branded caps, office T-shirts.",
        "When \"A buyer needs what you sell\" arrives, reply the same day with the full price including delivery, and a ready date you can actually meet. Buyers compare the total and the date, and a quote that comes in after they've chosen can't win.",
      ],
      button: { label: "Check your profile", url: `${c.base}/vendor` },
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// Who is due what
// ---------------------------------------------------------------------------------------------------

type Due = { account: Account; draft: OnboardingDraft };

/**
 * The onboarding emails due now. Pure reads. Skips anyone who unsubscribed (emailsOffAt), asked to be deleted,
 * or already has the step recorded. A person who already had the older welcome doesn't get a second one.
 */
export async function dueOnboardingEmails(now: Date, limit: number): Promise<Due[]> {
  if (!onboardingOn() || limit <= 0) return [];
  const out: Due[] = [];
  const t = now.getTime();
  const live = { deletionRequestedAt: null, emailsOffAt: null };

  const late = await db().account.findMany({
    where: { ...live, createdAt: { gte: new Date(t - WELCOME_WINDOW_MS), lte: now }, lifecycleEmails: { none: { kind: { in: ["onboard_welcome", "welcome"] } } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  for (const account of late) out.push({ account, draft: welcomeDraft(await onboardingContext(account)) });

  const nudgeable = await db().account.findMany({
    where: { ...live, createdAt: { gte: new Date(t - NUDGE_UNTIL_MS), lt: new Date(t - NUDGE_FROM_MS) }, lifecycleEmails: { none: { kind: "onboard_nudge" } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  for (const account of nudgeable) {
    const c = await onboardingContext(account);
    if (!c.activated) out.push({ account, draft: nudgeDraft(c) });
  }

  // Tips are the "news and tips" the sign-up box asks about: only with that consent, and a confirmed address.
  const tippable = await db().account.findMany({
    where: {
      ...live,
      marketingConsentAt: { not: null },
      emailVerifiedAt: { not: null },
      createdAt: { gte: new Date(t - TIPS_UNTIL_MS), lt: new Date(t - TIPS_FROM_MS) },
      lifecycleEmails: { none: { kind: "onboard_tips" } },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  for (const account of tippable) out.push({ account, draft: tipsDraft(await onboardingContext(account)) });

  // Never two onboarding emails to one person in the same pass.
  const seen = new Set<string>();
  return out.filter((d) => !seen.has(d.account.id) && Boolean(seen.add(d.account.id))).slice(0, limit);
}
