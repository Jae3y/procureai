/**
 * The legal pages' facts in one place. The pages are working drafts until a Nigerian lawyer has
 * reviewed them; LEGAL_REVIEWED switches off the draft notice once that has happened.
 */
export const LEGAL_REVIEWED = false;
export const LEGAL_UPDATED = "6 December 2026";
export const SUPPORT_EMAIL = "hello@procureai.com.ng";

/**
 * The registered business behind ProcureAI, exactly as on its CAC certificate: a business name (sole proprietorship),
 * so it has a BN number, not an RC number. No address is published.
 */
export const COMPANY_NAME = "PROCURE-AI TECHNOLOGIES";
export const COMPANY_BN = "9976366";
export const COMPANY_LINE = `${COMPANY_NAME} (BN ${COMPANY_BN})`;

export type LegalSection = { heading: string; paragraphs: string[] };

export const TERMS: LegalSection[] = [
  {
    heading: "Who we are",
    paragraphs: [`ProcureAI is run by ${COMPANY_LINE}, a business name registered in Nigeria with the Corporate Affairs Commission.`],
  },
  {
    heading: "What ProcureAI is",
    paragraphs: [
      "ProcureAI helps a buyer get quotes from vendors, checks each vendor's business registration and bank account, and pays the chosen vendor in two stages: usually 30% once the buyer's money is held and 70% on delivery. A seller's first 3 completed orders start with 10% and 90%, while they build a track record. Large orders get a check by a person before the first payment.",
      "We are not a party to the sale. The contract for the goods is between the buyer and the vendor. We arrange the checks and the payments, and keep a record of both.",
    ],
  },
  {
    heading: "Who moves the money",
    paragraphs: [
      "Payments are collected and paid out by a payment processor licensed by the Central Bank of Nigeria; the privacy policy names it. Your transfer goes to an account the processor opens for that one purchase. We never hold your money in a ProcureAI bank account, and we never earn interest on it.",
      "The payment processor's own terms apply to the payment itself.",
    ],
  },
  {
    heading: "Your account",
    paragraphs: [
      "Keep your password to yourself. You are responsible for what is done with your account until you tell us it has been misused.",
      "Vendors must give true business details. We check them on every purchase a vendor is considered for, and we remove vendors who give false details.",
    ],
  },
  {
    heading: "The marketplace",
    paragraphs: [
      "Sellers can list what they sell, with photos and prices. A seller is responsible for their listings being true, legal, and theirs to sell. We remove listings that are misleading, illegal, counterfeit, or unsafe, and may close the seller's account.",
      "You never pay a seller directly from a listing. Requesting from a listing opens a normal ProcureAI purchase, with the same checks, the same held payment, and the same delivery code.",
      "A listed price is the seller's guide. The price you pay is the one in the seller's quote, which you see before you approve.",
    ],
  },
  {
    heading: "Fees",
    paragraphs: ["ProcureAI is free while we run pilots. Before we charge anything, we will show the fee on the screen before you approve a purchase. Vendors cannot pay to be ranked higher."],
  },
  {
    heading: "What we are not responsible for",
    paragraphs: [
      "We check that a vendor's payout account belongs to them: for a registered business, against its CAC record; for a seller without a CAC registration, with their bank. We do not inspect goods. Use the delivery code, the photos and the problem report to protect yourself, as described on the refunds page.",
      "The AI that reads quotes can make mistakes. Read the vendor's own words, which we always show next to our reading of them.",
    ],
  },
  {
    heading: "Contact",
    paragraphs: [`Write to ${SUPPORT_EMAIL}.`],
  },
];

export const PRIVACY: LegalSection[] = [
  {
    heading: "Who is responsible for your data",
    paragraphs: [`${COMPANY_LINE} decides how your data is used. Under the Nigeria Data Protection Act 2023, it is the data controller.`],
  },
  {
    heading: "What we collect",
    paragraphs: [
      "Buyers: your name, email, what you ask to buy, and the messages and photos you add to an order.",
      "Vendors: business name, phone number, city, what you sell, CAC registration number, business bank account and email, your quotes, and the messages and photos you add to an order.",
      "From our payment processor: the results of business and bank account checks, and the status of every payment.",
    ],
  },
  {
    heading: "Why we use it",
    paragraphs: [
      "To run the purchase you asked for: send requests to vendors, check vendors, move the money, and keep a record both sides can rely on.",
      "To tell you when something needs you, in the app and, if email is turned on, by email, along with a welcome note and a post-delivery check-in.",
      "If you separately opt in to product news, we may send occasional tips or updates (at most once a week, with one-click unsubscribe in every email and in your account settings). We never sell your data.",
    ],
  },
  {
    heading: "Who sees it",
    paragraphs: [
      "Our payment processor, Kora (Korapay), to verify businesses and move money.",
      "Our AI providers — xKiro (primary) and Google (Gemini, backup) — receive the text of purchase requests and vendor replies so they can read them. xKiro passes that text on to the AI model company that writes the answer; it says it does not keep the content of requests in normal use, except a copy of a failed request for about 12 hours to find the fault. Before any text is sent, we remove long numbers (such as bank account numbers), phone numbers and email addresses from it. They never receive passwords. When our Google free-tier backup is used, Google may use that text to improve its products.",
      "Vercel hosts the website, Neon stores the database, and Resend sends our emails. Cloudflare runs the security check on the sign-up form and sees your device's network address while it does. Sentry receives technical reports when something on the site breaks: what failed and where, never your password, bank details or messages. Google Analytics 4 and PostHog (when enabled, and only if you accept analytics cookies) receive page visit counts, and PostHog also receives the steps of using ProcureAI (signing up, posting a request, a vendor quote, an order, a payment) tied to an internal account number, never your name, email, phone number, address, bank details, order contents, password or messages. We do not record your screen.",
      "A buyer sees the business details of vendors who quote; a vendor sees the request and, once chosen, the buyer's messages. The shareable record shows what was bought and the payment trail, not bank account numbers.",
    ],
  },
  {
    heading: "Where it is stored",
    paragraphs: [
      "Our hosting, database, email and AI providers run servers outside Nigeria. We only use providers that protect data under their own data protection commitments, as the Nigeria Data Protection Act 2023 requires for transfers abroad.",
    ],
  },
  {
    heading: "Cookies",
    paragraphs: [
      "Essential cookies: one that keeps you signed in, one that remembers a demo purchase, and short-lived ones used during sign-in and Google sign-in.",
      "Measurement cookies: a first-party cookie (pai_ft, kept for 30 days) remembers which campaign tag, referral code, or referring website brought you to ProcureAI (never a full URL) so we can see how new accounts found us, and a short-lived flag (pai_signup) counts completed sign-ups. Analytics cookies (Google Analytics 4 and PostHog, when enabled) are set only after you press Accept on the banner; your choice is kept in a first-party cookie (pai_consent, 180 days) and you can change it any time from \"Cookie choices\" in the page footer. We don't run third-party ads or sell your browsing history.",
    ],
  },
  {
    heading: "How long we keep it",
    paragraphs: ["Payment records are kept for as long as Nigerian law requires. Everything else is deleted when you ask us to delete your account, unless we need it to settle a dispute that is still open."],
  },
  {
    heading: "Your rights",
    paragraphs: [
      "You can download everything we hold about you from your account page, correct it, or ask us to delete your account. These rights come from the Nigeria Data Protection Act 2023.",
      `Questions or complaints: ${SUPPORT_EMAIL}. You can also complain to the Nigeria Data Protection Commission.`,
    ],
  },
];

export const REFUNDS: LegalSection[] = [
  {
    heading: "How the money is protected",
    paragraphs: [
      "Your money is held by our licensed payment processor once you pay. The vendor gets their first payment (30%, or 10% for a seller's first 3 orders) to start the order. The rest is released only when you enter the six-digit delivery code, or when the vendor marks the order delivered and you don't report a problem within the window shown on the order (72 hours unless stated otherwise).",
    ],
  },
  {
    heading: "If something goes wrong",
    paragraphs: [
      "Report a problem on the order page before Stage 2 is released. That stops the release. Both sides can add photos and notes, and a person at ProcureAI decides from that evidence.",
      "The decision can be to release Stage 2 to the vendor or to refund the held part to you. The first payment already made to the vendor is a matter between you and the vendor.",
    ],
  },
  {
    heading: "Paying too much or too little",
    paragraphs: [
      "If your transfer is short, the order waits for the rest; nothing is paid out. If you send more than the amount due, the extra is returned to the account it came from.",
    ],
  },
  {
    heading: "How refunds reach you",
    paragraphs: [`Refunds go back to the bank account the payment came from, through our payment processor. If a refund hasn't arrived within five working days, write to ${SUPPORT_EMAIL} with your order number.`],
  },
];
