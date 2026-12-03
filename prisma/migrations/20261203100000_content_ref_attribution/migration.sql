-- Post-level (utm_content) and creator (ref) attribution, for the daily growth stats. All nullable: older rows keep NULL.
ALTER TABLE "Account" ADD COLUMN "utmContent" TEXT;
ALTER TABLE "Account" ADD COLUMN "ref" TEXT;

-- Vendors registered through the Founding Vendors form keep their own first touch (they may open no account).
ALTER TABLE "VendorContact" ADD COLUMN "utmSource" TEXT;
ALTER TABLE "VendorContact" ADD COLUMN "utmMedium" TEXT;
ALTER TABLE "VendorContact" ADD COLUMN "utmCampaign" TEXT;
ALTER TABLE "VendorContact" ADD COLUMN "utmContent" TEXT;
ALTER TABLE "VendorContact" ADD COLUMN "ref" TEXT;
ALTER TABLE "VendorContact" ADD COLUMN "referrerHost" TEXT;
