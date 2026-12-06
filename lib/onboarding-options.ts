/** The choices offered when someone joins, shared by the sign-up flow and the welcome step after Google sign-in. */

export const INTENTS = [
  { value: "BUY", title: "Buy", hint: "Get quotes from vendors and pay safely" },
  { value: "SELL", title: "Sell", hint: "Get requests and get paid before you start" },
  { value: "BOTH", title: "Both", hint: "I buy and I sell" },
] as const;

export type Intent = (typeof INTENTS)[number]["value"];

/** Values match HEARD_FROM in lib/attribution.ts. */
export const HEARD = [
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "X", label: "X (Twitter)" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "FRIEND", label: "A friend or colleague" },
  { value: "EVENT", label: "An event" },
  { value: "SEARCH", label: "Google or another search" },
  { value: "OTHER", label: "Somewhere else" },
] as const;

export type HeardFrom = (typeof HEARD)[number]["value"];
