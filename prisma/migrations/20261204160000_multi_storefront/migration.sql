-- Support multiple business storefronts / conglomerate arms under a single Account login.
ALTER TABLE "VendorContact" ADD COLUMN "ownerAccountId" TEXT;

CREATE INDEX "VendorContact_ownerAccountId_idx" ON "VendorContact"("ownerAccountId");

ALTER TABLE "VendorContact"
  ADD CONSTRAINT "VendorContact_ownerAccountId_fkey"
  FOREIGN KEY ("ownerAccountId") REFERENCES "Account"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill existing linked vendor accounts so their current storefront is owned by that Account.
UPDATE "VendorContact" AS vc
SET "ownerAccountId" = a."id"
FROM "Account" AS a
WHERE a."vendorContactId" = vc."id" AND vc."ownerAccountId" IS NULL;
