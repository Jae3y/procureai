import { z } from "zod";

export const RC_PATTERN = /^(RC|BN|IT|LP|LLP)?\s?\d{4,10}$/i;

/** A CAC number is optional: plenty of good sellers are not registered. Left empty, the name on the bank account is needed instead. */
export const optionalRcNumber = z
  .string()
  .trim()
  .max(20)
  .refine((s) => s === "" || RC_PATTERN.test(s), "Use your CAC registration number, e.g. RC1482093 or BN9976366, or leave it empty")
  .optional();

export const ownerNameField = z.string().trim().max(120).optional();

type Issuer = { addIssue: (issue: { code: "custom"; path: (string | number)[]; message: string }) => void };

/** Without a CAC number there is nothing to check the bank account against but the seller's own name, so ask for it (two words at least). */
export function requireOwnerNameWithoutRc(v: { rcNumber?: string | undefined; ownerName?: string | undefined }, ctx: Issuer): void {
  if (v.rcNumber && v.rcNumber.trim() !== "") return;
  const words = (v.ownerName ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) ctx.addIssue({ code: "custom", path: ["ownerName"], message: "Enter your full name as it appears on your bank account" });
}

/** The bank and account number are optional on registration and on the profile: a seller can finish setup later. Empty means "not set yet". */
export const optionalBankCode = z
  .string()
  .trim()
  .refine((s) => s === "" || /^\d{3,6}$/.test(s), "Choose your bank")
  .optional();

export const optionalAccountNumber = z
  .string()
  .trim()
  .refine((s) => s === "" || /^\d{10}$/.test(s), "Account numbers are 10 digits")
  .optional();

/**
 * Payout details come as a set: both the bank and the account number, or neither. When they are given, the same rule as
 * before applies (no CAC number means the name on the account is needed, so the account can be checked against it).
 */
export function requirePayoutDetailsTogether(
  v: { bankCode?: string | undefined; accountNumber?: string | undefined; rcNumber?: string | undefined; ownerName?: string | undefined },
  ctx: Issuer,
): void {
  const hasBank = Boolean(v.bankCode?.trim());
  const hasAccount = Boolean(v.accountNumber?.trim());
  if (!hasBank && !hasAccount) return;
  if (!hasBank) ctx.addIssue({ code: "custom", path: ["bankCode"], message: "Choose your bank" });
  if (!hasAccount) ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "Enter your 10-digit account number" });
  requireOwnerNameWithoutRc(v, ctx);
}

export function hasPayoutDetails(v: { bankCode?: string | null | undefined; accountNumber?: string | null | undefined }): boolean {
  return Boolean(v.bankCode?.trim() && v.accountNumber?.trim());
}
