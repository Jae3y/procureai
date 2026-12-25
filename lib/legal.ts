/**
 * The legal pages' facts in one place. The pages are working drafts until a licensed Nigerian lawyer has
 * reviewed them; LEGAL_REVIEWED switches off the draft notice once that has happened.
 *
 * Statutory alignment checked against:
 *  - Nigeria Data Protection Act (NDPA) 2023 (Sections 25, 27, 34-43, 46)
 *  - NDPC General Application and Implementation Directive (GAID) 2025 (Articles 19, 27)
 *  - FCCPC Business Guidance on E-Commerce & Federal Competition and Consumer Protection Act (FCCPA)
 */
export const LEGAL_REVIEWED = false;
export const LEGAL_UPDATED = "13 December 2026";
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
      "We are not a party to the sale. The contract for the goods or services is between the buyer and the vendor. We arrange the checks and the payments, and keep a record of both.",
    ],
  },
  {
    heading: "Who moves the money",
    paragraphs: [
      "Payments are collected and paid out by a payment processor licensed by the Central Bank of Nigeria; the privacy policy names our processors. Your transfer goes to an account the processor opens for that one purchase. We never hold your money in a ProcureAI bank account, and we never earn interest on it.",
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
    heading: "The marketplace and prohibited items",
    paragraphs: [
      "Sellers can list what they sell, with photos and prices. A seller is responsible for their listings being true, legal, and theirs to sell. We remove listings that are misleading, illegal, counterfeit, unsafe, or involve prohibited or unlicensed regulated activities (including betting, gambling, or unlawful financial schemes), and may close the seller's account.",
      "You never pay a seller directly from a listing. Requesting from a listing opens a normal ProcureAI purchase, with the same checks, the same held payment, and the same delivery code.",
      "A listed price is the seller's guide. The exact price, delivery date, and any applicable platform fee are shown clearly before you approve and pay.",
    ],
  },
  {
    heading: "Fees",
    paragraphs: [
      "ProcureAI is free while we run pilots. Before we charge anything, we will show the exact fee on the screen before you approve a purchase. Vendors cannot pay to be ranked higher.",
    ],
  },
  {
    heading: "What we are not responsible for",
    paragraphs: [
      "We check that a vendor's payout account belongs to them: for a registered business, against its CAC record; for a seller without a CAC registration, with their bank. We do not physically inspect goods. Use the delivery code, the photos, and the problem report to protect yourself, as described on the refunds page.",
      "The AI that reads quotes can make mistakes. Read the vendor's own words, which we always show next to our reading of them.",
      "Nothing in these terms limits any statutory rights you have under Nigerian consumer protection law, including the Federal Competition and Consumer Protection Act.",
    ],
  },
  {
    heading: "Complaints, governing law, and contact",
    paragraphs: [
      `If you have a complaint about an order, a listing, or our service, write to ${SUPPORT_EMAIL} with your order number or account email. We aim to acknowledge complaints within one working day and resolve them promptly.`,
      "These terms are governed by the laws of the Federal Republic of Nigeria, and any dispute that cannot be settled informally is subject to the courts of Nigeria.",
    ],
  },
];

export const PRIVACY: LegalSection[] = [
  {
    heading: "Who is responsible for your data",
    paragraphs: [
      `${COMPANY_LINE} decides how your data is used. Under the Nigeria Data Protection Act 2023, it is the data controller. You can reach us for any privacy request or complaint at ${SUPPORT_EMAIL}.`,
    ],
  },
  {
    heading: "What we collect",
    paragraphs: [
      "Buyers: your name, email, optional phone number, what you ask to buy, and the messages and photos you add to an order.",
      "Vendors: business name, phone number, city, what you sell, CAC registration number (if provided), account holder name, business bank account and email, your quotes, listings, and the messages and photos you add to an order.",
      "From our payment and verification processors: the results of business and bank account checks, and the status of every payment.",
    ],
  },
  {
    heading: "Why we use it and our lawful bases",
    paragraphs: [
      "Contract (NDPA 2023, s. 25(1)(b)(i)): to run the purchase or vendor account you asked for — sending requests to vendors, checking business and bank details, moving payments in stages, and keeping an order record both sides can rely on.",
      "Legal obligation (NDPA 2023, s. 25(1)(b)(ii)): to keep payment and accounting records, prevent fraud, and comply with Nigerian financial, tax, and regulatory rules.",
      "Legitimate interest (NDPA 2023, s. 25(1)(b)(v)): to secure accounts, stop abuse, fix technical errors, and send essential order notifications and a post-delivery check-in.",
      "Consent (NDPA 2023, s. 25(1)(a)): for optional analytics cookies (only after you press Accept on the cookie banner) and for optional product tips or news (only if you separately opt in, at most once a week, with one-click unsubscribe). You can withdraw consent at any time as easily as you gave it. We never sell your data.",
    ],
  },
  {
    heading: "Automated reading and vendor ranking",
    paragraphs: [
      "We use automated software and AI to read purchase requests, structure vendor quotes, and suggest a ranked recommendation based on verified status, price, delivery date, and past reliability.",
      "No purchase or payout is approved automatically without a person: the buyer always reviews the vendor's original quote and chooses whether to approve and pay, and disputes or large orders are reviewed by a person at ProcureAI. Under Section 37 of the Nigeria Data Protection Act 2023, you may ask us to review or explain any automated output by writing to " +
        `${SUPPORT_EMAIL}.`,
    ],
  },
  {
    heading: "Who sees it",
    paragraphs: [
      "Our payment and verification processors — Kora (Korapay) and Paystack — to verify business registrations, confirm bank account ownership, collect transfers, and send payouts. We also use an automated compliance screening processor to check vendor businesses and directors against sanctions, politically exposed person, and adverse-media lists before escrow funds move.",
      "Our AI providers — Amazon Web Services (AWS Bedrock, zero-data-training enterprise AI when enabled), xKiro, and Google (Gemini, backup) — receive the text of purchase requests and vendor replies so they can read them. Before any text is sent, we remove long numbers (such as bank account numbers), phone numbers and email addresses from it. They never receive passwords. Where xKiro is used, it passes text to the underlying model company and does not keep content in normal use (except a failed request copy for about 12 hours). When our Google free-tier backup is used, Google may use that text to improve its products.",
      "Vercel hosts the website, Amazon Web Services (AWS RDS / S3) and Neon store the database and private photos, Resend sends our emails, and Infobip delivers SMS and WhatsApp order alerts and delivery handover codes when you provide a phone number. Cloudflare runs the security check on the sign-up form and sees your device's network address while it does. Sentry receives technical reports when something on the site breaks: what failed and where, never your password, bank details or messages. Google Analytics 4 and PostHog (when enabled, and only if you accept analytics cookies) receive page visit counts, and PostHog also receives the steps of using ProcureAI (signing up, posting a request, a vendor quote, an order, a payment) tied to an internal account number, never your name, email, phone number, address, bank details, order contents, password or messages. We do not record your screen.",
      "A buyer sees the business details of vendors who quote; a vendor sees the request and, once chosen, the buyer's messages. The shareable record shows what was bought and the payment trail, not bank account numbers.",
    ],
  },
  {
    heading: "Where it is stored",
    paragraphs: [
      "Our hosting, database, email and AI providers run servers outside Nigeria. We only use providers that protect data under binding data protection commitments and safeguards, as required by Part VIII (Sections 41–43) of the Nigeria Data Protection Act 2023 for transfers outside Nigeria.",
    ],
  },
  {
    heading: "Cookies",
    paragraphs: [
      "Essential cookies: one that keeps you signed in, one that remembers a demo purchase, and short-lived ones used during sign-in and Google sign-in.",
      "Measurement cookies: a first-party cookie (pai_ft, kept for 30 days) remembers which campaign tag, referral code, or referring website brought you to ProcureAI (never a full URL) so we can see how new accounts found us, and a short-lived flag (pai_signup) counts completed sign-ups. Analytics cookies (Google Analytics 4 and PostHog, when enabled) are set only after you press Accept on the conspicuous cookie banner; your choice is kept in a first-party cookie (pai_consent, 180 days) and you can accept, reject, or withdraw consent any time from \"Cookie choices\" in the page footer. We don't run third-party ads or sell your browsing history.",
    ],
  },
  {
    heading: "Security and data breaches",
    paragraphs: [
      "We protect your data with encrypted connections, hashed passwords, optional two-step sign-in, and strict database access controls.",
      "If a personal data breach occurs that is likely to risk your rights and freedoms, we will notify the Nigeria Data Protection Commission within 72 hours of becoming aware of it (NDPA 2023, s. 40(2)), and where there is a high risk to you, we will inform you directly in plain language with practical steps to protect yourself (s. 40(3)).",
    ],
  },
  {
    heading: "How long we keep it",
    paragraphs: [
      "Payment, invoice, and transaction records are kept for at least 6 years (or longer where Nigerian financial, tax, or regulatory law requires). Other account and profile data is deleted without undue delay when you ask us to delete your account, unless we need it to resolve an open dispute or legal claim.",
    ],
  },
  {
    heading: "Your rights",
    paragraphs: [
      "Under Part VI (Sections 34–38) of the Nigeria Data Protection Act 2023, you have the right to: access and download a copy of your data in electronic format from your account page (data portability); correct inaccurate details (rectification); ask us to delete your account (erasure); ask us to restrict processing while a request or dispute is being resolved; withdraw consent at any time; and object to processing, including objecting to direct marketing at any time.",
      `For prompt internal help with any privacy request or grievance, write to ${SUPPORT_EMAIL}. Under Section 46(1) of the Nigeria Data Protection Act 2023, you also have the right to lodge a complaint with the Nigeria Data Protection Commission (NDPC).`,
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
      "Report a problem on the order page before Stage 2 is released. That stops the release immediately. Both sides can add photos and notes, and a person at ProcureAI reviews the evidence and decides fairly.",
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
    heading: "How refunds reach you and consumer rights",
    paragraphs: [
      `Refunds go back to the bank account the payment came from, through our payment processor. If a refund hasn't arrived within five working days, write to ${SUPPORT_EMAIL} with your order number.`,
      "Nothing in this policy limits your statutory rights as a consumer under Nigerian law, including the Federal Competition and Consumer Protection Act.",
    ],
  },
];
