-- Mobile readiness: rotatable device sessions (Bearer + refresh tokens), push notification devices, and push outbox tracking.

ALTER TABLE "Notification" ADD COLUMN "pushedAt" TIMESTAMP(3);
CREATE INDEX "Notification_pushedAt_createdAt_idx" ON "Notification"("pushedAt", "createdAt");

CREATE TABLE "DeviceSession" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "sessionVersion" INTEGER NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "deviceName" TEXT NOT NULL DEFAULT '',
    "lastIp" TEXT,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeviceSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeviceSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeviceSession_platform" CHECK ("platform" IN ('ios', 'android', 'web')),
    CONSTRAINT "DeviceSession_deviceName_len" CHECK (char_length("deviceName") <= 120),
    CONSTRAINT "DeviceSession_hash_hex" CHECK ("refreshTokenHash" ~ '^[a-f0-9]{64}$'),
    CONSTRAINT "DeviceSession_sessionVersion_pos" CHECK ("sessionVersion" >= 1)
);

CREATE UNIQUE INDEX "DeviceSession_refreshTokenHash_key" ON "DeviceSession"("refreshTokenHash");
CREATE INDEX "DeviceSession_accountId_revokedAt_idx" ON "DeviceSession"("accountId", "revokedAt");
CREATE INDEX "DeviceSession_expiresAt_idx" ON "DeviceSession"("expiresAt");

CREATE TABLE "PushDevice" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "p256dh" TEXT,
    "authSecret" TEXT,
    "deviceName" TEXT NOT NULL DEFAULT '',
    "disabledAt" TIMESTAMP(3),
    "lastSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PushDevice_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PushDevice_provider" CHECK ("provider" IN ('expo', 'fcm', 'apns', 'webpush')),
    CONSTRAINT "PushDevice_platform" CHECK ("platform" IN ('ios', 'android', 'web')),
    CONSTRAINT "PushDevice_token_len" CHECK (char_length("token") BETWEEN 8 AND 2048),
    CONSTRAINT "PushDevice_hash_hex" CHECK ("tokenHash" ~ '^[a-f0-9]{64}$'),
    CONSTRAINT "PushDevice_deviceName_len" CHECK (char_length("deviceName") <= 120),
    CONSTRAINT "PushDevice_webpush_keys" CHECK ("provider" <> 'webpush' OR ("p256dh" IS NOT NULL AND "authSecret" IS NOT NULL))
);

CREATE UNIQUE INDEX "PushDevice_tokenHash_key" ON "PushDevice"("tokenHash");
CREATE INDEX "PushDevice_accountId_disabledAt_idx" ON "PushDevice"("accountId", "disabledAt");
