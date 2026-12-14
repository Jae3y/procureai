import { afterEach, describe, expect, it } from "vitest";
import { bedrockEnabled } from "@/lib/ai/bedrock";
import { resetEnvCache } from "@/lib/env";
import { photoBody, s3Enabled } from "@/lib/storage/photos";

afterEach(() => {
  process.env.AWS_ACCESS_KEY_ID = "";
  process.env.AWS_SECRET_ACCESS_KEY = "";
  process.env.AWS_S3_BUCKET = "";
  process.env.AWS_BEDROCK_MODEL = "";
  resetEnvCache();
});

describe("AWS Bedrock & S3 activation guards", () => {
  it("stays disabled when AWS credentials or resource names are unset", () => {
    expect(bedrockEnabled()).toBe(false);
    expect(s3Enabled()).toBe(false);
  });

  it("enables Bedrock and S3 independently once credentials and target are configured", () => {
    process.env.AWS_ACCESS_KEY_ID = "AKIAEXAMPLE000000000";
    process.env.AWS_SECRET_ACCESS_KEY = "example-secret-key-for-unit-tests-only";
    process.env.AWS_BEDROCK_MODEL = "us.amazon.nova-pro-v1:0";
    process.env.AWS_S3_BUCKET = "procureai-photos";
    resetEnvCache();

    expect(bedrockEnabled()).toBe(true);
    expect(s3Enabled()).toBe(true);
  });

  it("returns null safely for an s3:// photoUrl when S3 is not configured", async () => {
    const res = await photoBody({ photo: null, photoType: "image/jpeg", photoUrl: "s3://procureai-photos/listings/abc.jpg" });
    expect(res).toBeNull();
  });
});
