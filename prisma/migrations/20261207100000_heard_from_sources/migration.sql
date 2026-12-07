-- "How did you hear about us?" is now also asked on the vendor registration form, with a short free-text note for "Other".
-- Account.heardFrom already exists; add the note to it, and both fields to VendorContact. All optional, no backfill.
ALTER TABLE "Account" ADD COLUMN "heardFromDetail" TEXT;
ALTER TABLE "VendorContact" ADD COLUMN "heardFrom" TEXT;
ALTER TABLE "VendorContact" ADD COLUMN "heardFromDetail" TEXT;
