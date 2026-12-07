/** The choices offered when someone joins, shared by the sign-up flow and the welcome step after Google sign-in. */

export const INTENTS = [
  { value: "BUY", title: "Buy", hint: "Get quotes from vendors and pay safely" },
  { value: "SELL", title: "Sell", hint: "Get requests and get paid before you start" },
  { value: "BOTH", title: "Both", hint: "I buy and I sell" },
] as const;

export type Intent = (typeof INTENTS)[number]["value"];

/**
 * The choices shown for "How did you hear about us?". Values match HEARD_FROM in lib/attribution.ts, which also still
 * accepts the older answers (WhatsApp, Instagram, X, Facebook, an event) so earlier sign-ups keep their value.
 */
export const HEARD = [
  { value: "FOUNDER", label: "A reply or post from the founder" },
  { value: "SEARCH", label: "Search" },
  { value: "FRIEND", label: "A friend or colleague" },
  { value: "SOCIAL", label: "Social media" },
  { value: "OTHER", label: "Other" },
] as const;

export type HeardFrom = (typeof HEARD)[number]["value"];
