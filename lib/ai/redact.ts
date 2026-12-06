/**
 * Removes personal identifiers from text before it is sent to an AI provider. Vendors often write their bank account
 * in a quote ("pay to GTB 0123456789") and their phone number at the bottom; the model never needs either to read a
 * price, a quantity or a delivery date, and the privacy policy promises providers don't receive bank details.
 *
 * Only what the model is shown changes. The checks that a price or percentage really appears in the vendor's words run
 * against the original text, and naira amounts (9 digits or fewer, usually with commas) are never touched.
 */

/** Nigerian mobile numbers: 0803 123 4567, 08031234567, +234 803 123 4567, 2348031234567. */
const NG_PHONE = /(?:\+?234[\s-]?|\b0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}\b/g;
/** Any unbroken run of ten or more digits: bank account numbers (NUBAN, 10 digits), BVN and NIN (11 digits), cards. */
const LONG_NUMBER = /\b\d{10,}\b/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export function redactForAi(text: string): string {
  return text
    .replace(NG_PHONE, "[phone number removed]")
    .replace(LONG_NUMBER, "[number removed]")
    .replace(EMAIL, "[email removed]");
}
