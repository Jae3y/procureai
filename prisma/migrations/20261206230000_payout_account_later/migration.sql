-- A seller can register with just the business and add the CAC number, payout account and account-holder name later; the quote
-- form and the vendor checks still insist on them before any money moves. A registered profile needs an email, and the bank
-- details stay all-or-nothing.
ALTER TABLE "VendorContact" DROP CONSTRAINT "registered_profile_complete";
ALTER TABLE "VendorContact" ADD CONSTRAINT "registered_profile_complete" CHECK ("registeredAt" IS NULL OR "email" IS NOT NULL);
ALTER TABLE "VendorContact" ADD CONSTRAINT "bank_details_together" CHECK (("bankCode" IS NULL) = ("accountNumber" IS NULL)) NOT VALID;
