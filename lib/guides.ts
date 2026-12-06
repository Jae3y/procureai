/**
 * Plain-language guides for people searching for help with the problem ProcureAI solves: buying from vendors they
 * don't know. Each is useful without ProcureAI; the last section says what ProcureAI does about it, and only things
 * the product really does. Never call ProcureAI an escrow service (a legal question that is still open).
 * "{graceHours}" in a line is replaced with the live waiting period after a vendor's proof of delivery.
 * Text may contain [link text](https://… or /path) links; nothing else is interpreted.
 */

export type GuideSection = { id: string; heading: string; paragraphs: string[]; bullets?: string[] };

export type Guide = {
  slug: string;
  title: string;
  /** Shown in search results and link previews: one sentence, under about 155 characters. */
  description: string;
  published: string;
  modified: string;
  intro: string[];
  sections: GuideSection[];
  /** What ProcureAI does about this, as short factual lines. */
  helps: string[];
};

/** The guide that has its own page file, listed here so the index and "more guides" links can show it. */
export const CHECK_A_VENDOR = {
  slug: "check-a-vendor-before-you-pay",
  title: "How to check a vendor in Nigeria before you pay",
  description: "Six checks to run before you send money to a vendor you don't know: CAC number, account name, payment terms, delivery proof and a paper trail.",
} as const;

const PUBLISHED = "2026-12-06";

export const GUIDES: readonly Guide[] = [
  {
    slug: "avoid-online-vendor-scams-nigeria",
    title: "How to avoid being scammed by online vendors in Nigeria",
    description: "Warning signs of a bad vendor, what to do before you send money, and how to limit what you can lose when you buy from someone you don't know.",
    published: PUBLISHED,
    modified: PUBLISHED,
    intro: [
      "Buying from a vendor you found on Instagram, WhatsApp or through a friend of a friend is normal now, and most of those vendors are honest. The ones that are not rely on the same few tricks. If you know them, you can spot most problems before any money moves.",
    ],
    sections: [
      {
        id: "signs",
        heading: "Warning signs worth stopping for",
        paragraphs: ["One sign on its own may mean nothing. Two or three together mean you should slow down."],
        bullets: [
          "Pressure to pay now: a price that ends today, or only one item left, when you have not yet been given a written quote.",
          "A price far below everyone else's for the same thing.",
          "Full payment in advance as the only option, with no part to be paid on delivery.",
          "An account name that does not match the business, or a request to pay a relative, a friend or a \"manager\" this once.",
          "No way to reach them except one chat, and no willingness to talk on a call or a video call.",
          "Refusing to show a sample, a photo of the actual stock, or work they have done before.",
          "Changing the price, the quantity or the delivery date after you agreed.",
        ],
      },
      {
        id: "before",
        heading: "What to do before you send any money",
        paragraphs: [
          "Ask for their CAC number if they are registered and look it up, and compare the name on the record with the name on the account you are about to pay. Your bank app shows the account name before you confirm a transfer. Stop at that screen and read it.",
          "Get the item, quantity, total price, delivery cost and delivery date in one written message. If they will not write it down, that tells you something.",
        ],
      },
      {
        id: "limit",
        heading: "Limit what you can lose",
        paragraphs: [
          "Do not send the whole amount before the work starts. Pay a part first and the rest when you have the goods. For a vendor you have never used, make the first part small, or make a small first order to see how they behave.",
          "Pay by bank transfer to the named business account and keep the receipt. Cash handed over with no record, or payment to a personal account with no link to the business, leaves you with nothing to show anyone.",
        ],
      },
      {
        id: "wrong",
        heading: "If something goes wrong",
        paragraphs: [
          "Act the same day. Save the chat, the quote and the transfer receipt, then tell your bank straight away and ask what they can do. Report it to the police as well, with your records. The sooner a bank hears about a transfer, the better the chance of anything being done.",
        ],
      },
    ],
    helps: [
      "Every vendor is checked before you can pay them: their business against CAC records, and their payout account against the business or one of its directors. A seller without a CAC number is checked by their bank account, and the name on it must match the name they gave.",
      "You pay into a bank account opened for that purchase only. The vendor gets a first part to start (30%, or 10% for a seller new to ProcureAI) and the rest only when delivery is confirmed.",
      "Delivery is confirmed with a 6-digit code you give the vendor when you have the goods, or by the vendor's proof of delivery followed by {graceHours} hours for you to report a problem.",
      "If you press \"Something's wrong\", payouts freeze and a person at ProcureAI looks at the evidence from both sides.",
    ],
  },
  {
    slug: "check-cac-registration-nigeria",
    title: "How to check if a Nigerian business is CAC registered",
    description: "What RC and BN numbers mean, how to look a business up on the CAC register, what to compare, and why registration alone does not make a vendor safe.",
    published: PUBLISHED,
    modified: PUBLISHED,
    intro: [
      "The Corporate Affairs Commission (CAC) keeps the public register of businesses in Nigeria. Checking a vendor there takes a few minutes and tells you whether the business exists and who stands behind it. It does not tell you whether the vendor is good at their job, so treat it as one check among several.",
    ],
    sections: [
      {
        id: "numbers",
        heading: "What the numbers mean",
        paragraphs: ["Ask the vendor for their registration number and what kind it is."],
        bullets: [
          "RC: a registered company, such as a limited company. It has directors and shareholders.",
          "BN: a registered business name, used by sole traders and partnerships. It has a proprietor or partners.",
          "IT: incorporated trustees, such as an association or a non-profit. Not usually a trading business.",
        ],
      },
      {
        id: "lookup",
        heading: "How to look it up",
        paragraphs: [
          "Go to the [CAC website](https://www.cac.gov.ng/) and use its public search for a registered business. Search by the number if you have it, or by the exact name. The result shows the registered name, the type, the status and the people attached to it.",
          "Searching by name alone can return several similar names, so ask for the number. A vendor who is registered can give it to you straight away.",
        ],
      },
      {
        id: "compare",
        heading: "What to compare",
        paragraphs: ["A record that exists is not enough. Check four things against what the vendor told you:"],
        bullets: [
          "The registered name is the name they trade under, or they can explain the difference.",
          "The status is active, not inactive or struck off.",
          "The proprietor, director or partner named on the record is someone you can connect to the person you are dealing with.",
          "The account you are asked to pay belongs to the business or to one of those named people.",
        ],
      },
      {
        id: "limits",
        heading: "What registration does not tell you",
        paragraphs: [
          "A registered business can still deliver late or badly, and a new, honest seller may not be registered yet. Many good small sellers are not. No CAC number is not proof of fraud, but it means the other checks matter more: the account name, a written quote, paying in stages and agreeing how delivery will be confirmed.",
        ],
      },
    ],
    helps: [
      "ProcureAI looks up the vendor's CAC record for you before you can pay them, and checks that the payout account belongs to the business or to one of its directors or proprietors.",
      "A seller without a CAC number can still sell: they are checked by their bank account, the name on it must match the name they gave, and purchases from them are capped at a lower amount.",
      "A vendor whose registration can't be found or is not active can't be chosen, and ProcureAI tells you why.",
    ],
  },
  {
    slug: "pay-a-supplier-in-stages",
    title: "How to pay a supplier in stages instead of all upfront",
    description: "Why part-payment protects you, how to split a payment fairly, what to agree in writing, and how to confirm delivery before the final payment.",
    published: PUBLISHED,
    modified: PUBLISHED,
    intro: [
      "When you pay a supplier everything before the work starts, you carry all of the risk. When you pay everything on delivery, the supplier carries it, and a fair supplier often cannot buy materials without something up front. Paying in stages shares the risk between you.",
    ],
    sections: [
      {
        id: "split",
        heading: "How to split the payment",
        paragraphs: [
          "A common split is a smaller part to start and the rest on delivery. Thirty percent to start is a widely used figure. For a supplier you have never used, start lower, or place a small first order and pay more on the next one.",
          "Bigger or custom jobs, such as printing or tailoring, may need a larger first part to buy materials. In that case ask what the first part is for, and agree a middle step: a photo or a sample before the next payment.",
        ],
      },
      {
        id: "writing",
        heading: "Agree these in writing first",
        paragraphs: ["Put this in one message, and keep it:"],
        bullets: [
          "What you are buying: item, quantity, size or specification.",
          "The total price, what is included, and who pays for delivery.",
          "How much is paid when, and what must have happened before each payment.",
          "The delivery date, and what happens if it is missed.",
          "How delivery will be confirmed.",
        ],
      },
      {
        id: "confirm",
        heading: "Confirm delivery before the final payment",
        paragraphs: [
          "Decide in advance what counts as delivered. Best: you receive the goods and check them against the agreement before releasing the final part. If you cannot be there, agree on proof such as a photo or a signed waybill, and a short period in which you can raise a problem.",
          "Never release the final payment because you are told the goods are on the way.",
        ],
      },
      {
        id: "dispute",
        heading: "When the goods are not right",
        paragraphs: [
          "If part of the order is wrong, say so in writing straight away, with photos, and before you release the final payment. Keep the part you have not yet paid until it is sorted out. This is the main reason staged payment is worth the extra step.",
        ],
      },
    ],
    helps: [
      "ProcureAI does the staging for you. You pay the full amount into a bank account opened for that purchase only, and it is held. The vendor receives a first part once your payment is confirmed (30%, or 10% for a seller new to ProcureAI), and the rest only when delivery is confirmed.",
      "Delivery is confirmed with a 6-digit code you give the vendor when you have the goods, or by the vendor's proof of delivery followed by {graceHours} hours for you to report a problem.",
      "If you press \"Something's wrong\", payouts freeze and a person at ProcureAI looks at the evidence from both sides.",
    ],
  },
  {
    slug: "buy-for-a-group-safely",
    title: "How to buy for a group safely: event merch, uniforms and office supplies",
    description: "How to buy T-shirts, lab coats, chairs or supplies with other people's money: compare quotes, pay in stages and keep a record you can show everyone.",
    published: PUBLISHED,
    modified: PUBLISHED,
    intro: [
      "Buying for a class, an event, a church group or an office is different from buying for yourself. The money belongs to many people, and everyone will want to know where it went. A mistake or a vanished vendor is not only your problem. Here is how to run it so you can answer any question afterwards.",
    ],
    sections: [
      {
        id: "spec",
        heading: "Write down exactly what you need",
        paragraphs: [
          "Before you ask anyone for a price, write the quantity, sizes or specification, the colours or branding, the deadline and the budget. Send the same message to every vendor so the replies can be compared.",
          "For clothing, collect the sizes from your group first and add a few spares. Changing the numbers after the order is placed is where costs jump.",
        ],
      },
      {
        id: "quotes",
        heading: "Get several quotes, and compare like with like",
        paragraphs: [
          "Ask at least three vendors. Put the replies side by side and compare the total price including delivery, how much they want upfront, and when they can deliver. The cheapest is not always the best if it is the one asking for everything in advance.",
        ],
      },
      {
        id: "pay",
        heading: "Pay in stages and keep every receipt",
        paragraphs: [
          "Never pay all of a group's money in one go to a vendor you have not used. Pay a part to start and the rest when the goods arrive and have been checked. Pay by transfer to a business account, not in cash, and save each receipt.",
          "Pay from a bank account or in a way that leaves a trail. Someone paying from a personal account and \"settling later\" is how disputes begin.",
        ],
      },
      {
        id: "record",
        heading: "Keep one record you can share",
        paragraphs: [
          "At the end you should be able to show contributors who the vendor was, what was agreed, what was paid and when, and when the goods arrived. A simple document with those four things, and the receipts, answers most questions before they are asked.",
        ],
      },
    ],
    helps: [
      "You describe what you need in one sentence and ProcureAI asks vendors that match, then puts their replies side by side in the same format so they are easy to compare.",
      "Every vendor you can choose has been checked, and your payment is held and released in stages: a first part to the vendor once your payment is confirmed, the rest when delivery is confirmed.",
      "Every purchase ends with a record showing the vendor, the checks and each payment, which you can share by link with the people who chipped in.",
    ],
  },
  {
    slug: "compare-supplier-quotes",
    title: "How to compare supplier quotes fairly",
    description: "A checklist for comparing quotes from different suppliers: total price, what's included, payment terms, delivery time and how long the price holds.",
    published: PUBLISHED,
    modified: PUBLISHED,
    intro: [
      "Three suppliers, three replies, three different formats: one gives a price each, one a total, one a long message with the price somewhere in the middle. Comparing them fairly is half the work of buying well. This is a simple way to do it.",
    ],
    sections: [
      {
        id: "same",
        heading: "Make sure they all quoted the same thing",
        paragraphs: [
          "Check the quantity, the size or specification, the material and the finish. A lower price for a thinner fabric or a smaller print is not a better deal. If a quote leaves something out, ask before you compare.",
        ],
      },
      {
        id: "total",
        heading: "Compare the total, not the unit price",
        paragraphs: [
          "Work every quote out as one number: what you will actually pay to have the goods in your hands. That means unit price multiplied by quantity, plus delivery, plus any set-up, design, printing or packaging charge, plus anything they say is extra.",
          "Ask directly: \"Is this the total I will pay, with delivery to my address?\" and get the answer in writing.",
        ],
      },
      {
        id: "terms",
        heading: "Then compare the terms",
        paragraphs: ["Two suppliers with the same total can still be very different to deal with. Put these side by side:"],
        bullets: [
          "How much they want before they start, and when the rest is due.",
          "The delivery or ready date, and whether it is a promise or an estimate.",
          "How long the price is valid, since prices can change within days.",
          "What happens if something is wrong, late or short.",
          "Whether they can be checked: a CAC number, an account name that matches, work they have done before.",
        ],
      },
      {
        id: "decide",
        heading: "How to decide",
        paragraphs: [
          "Remove any supplier you cannot verify, or who wants everything in advance with no protection. From what is left, choose on total price and delivery date. A slightly higher price from a supplier who agrees to staged payment and has a verifiable record is usually the cheaper choice once you count the risk.",
        ],
      },
    ],
    helps: [
      "Vendors reply in their own words, as they would on WhatsApp. ProcureAI reads each reply and puts the unit price, total, upfront share and ready date into one comparison table, next to the original message so you can check it.",
      "It shows which vendors passed the checks and recommends one, with the reason. You approve once; nothing is paid until you do.",
      "Your payment is held and the vendor is paid in stages, with the last part released only when delivery is confirmed.",
    ],
  },
];

export function guideBySlug(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
