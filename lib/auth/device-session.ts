import { randomToken, sha256Hex, signSession, verifySession } from "@/lib/crypto";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import type { Account } from "@/lib/generated/prisma/client";

/**
 * Native and app device sessions:
 *  - Access token (`pa_at_...`): 15-minute HMAC-signed token carrying `accountId:sessionVersion:sessionId`,
 *    HKDF-separated from browser cookies (`mobile-access`).
 *  - Refresh token (`pa_rt_...`): 30-day opaque secret stored only as SHA-256 in `DeviceSession`, rotated on every
 *    refresh so a replayed old refresh token revokes the compromised session immediately.
 *  - Password changes and "sign out everywhere" increment `Account.sessionVersion`, invalidating every token at once.
 */

export const ACCESS_TOKEN_PREFIX = "pa_at_";
export const REFRESH_TOKEN_PREFIX = "pa_rt_";
export const ACCESS_TOKEN_TTL_S = 15 * 60;
export const REFRESH_TOKEN_TTL_S = 30 * 24 * 60 * 60;

export type DevicePlatform = "ios" | "android" | "web";

export type IssuedTokens = {
  sessionId: string;
  tokenType: "Bearer";
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  expiresAt: string;
  refreshExpiresAt: string;
};

function mintAccessToken(account: Pick<Account, "id" | "sessionVersion">, sessionId: string): { accessToken: string; expiresAt: string } {
  const signed = signSession("mobile-access", `${account.id}:${account.sessionVersion}:${sessionId}`, ACCESS_TOKEN_TTL_S);
  const expiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_S * 1000).toISOString();
  return { accessToken: `${ACCESS_TOKEN_PREFIX}${signed}`, expiresAt };
}

function mintRefreshSecret(): { refreshToken: string; refreshTokenHash: string } {
  const refreshToken = `${REFRESH_TOKEN_PREFIX}${randomToken(32)}`;
  return { refreshToken, refreshTokenHash: sha256Hex(refreshToken) };
}

export async function issueDeviceSession(
  account: Pick<Account, "id" | "sessionVersion">,
  opts: { platform: DevicePlatform; deviceName?: string | undefined; ip?: string | undefined },
): Promise<IssuedTokens> {
  const { refreshToken, refreshTokenHash } = mintRefreshSecret();
  const refreshExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_S * 1000);
  const cleanName = (opts.deviceName ?? "").trim().slice(0, 120);
  const session = await db().deviceSession.create({
    data: {
      accountId: account.id,
      sessionVersion: account.sessionVersion,
      refreshTokenHash,
      platform: opts.platform,
      deviceName: cleanName,
      lastIp: opts.ip && opts.ip !== "local" ? opts.ip.slice(0, 64) : null,
      expiresAt: refreshExpires,
    },
  });
  const { accessToken, expiresAt } = mintAccessToken(account, session.id);
  return {
    sessionId: session.id,
    tokenType: "Bearer",
    accessToken,
    refreshToken,
    expiresIn: ACCESS_TOKEN_TTL_S,
    expiresAt,
    refreshExpiresAt: refreshExpires.toISOString(),
  };
}

export function parseMobileAccessToken(token: string | undefined): { accountId: string; sessionVersion: number; sessionId: string } | null {
  if (!token || !token.startsWith(ACCESS_TOKEN_PREFIX)) return null;
  const subject = verifySession("mobile-access", token.slice(ACCESS_TOKEN_PREFIX.length));
  if (!subject) return null;
  const [accountId, versionRaw, sessionId] = subject.split(":");
  const sessionVersion = Number.parseInt(versionRaw ?? "", 10);
  if (!accountId || !sessionId || !Number.isInteger(sessionVersion) || sessionVersion < 1) return null;
  return { accountId, sessionVersion, sessionId };
}

export async function accountForBearerToken(token: string | undefined): Promise<{ account: Account; sessionId: string } | null> {
  const parsed = parseMobileAccessToken(token);
  if (!parsed) return null;
  const session = await db().deviceSession.findUnique({
    where: { id: parsed.sessionId },
    include: { account: true },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  if (session.accountId !== parsed.accountId) return null;
  if (session.sessionVersion !== parsed.sessionVersion || session.account.sessionVersion !== parsed.sessionVersion) return null;
  return { account: session.account, sessionId: session.id };
}

export async function rotateDeviceSession(refreshToken: string, ip?: string): Promise<{ tokens: IssuedTokens; account: Account }> {
  const invalid = () => new DomainError("invalid_refresh_token", "Your session expired. Please sign in again.", 401);
  if (!refreshToken.startsWith(REFRESH_TOKEN_PREFIX) || refreshToken.length < 24) throw invalid();
  const currentHash = sha256Hex(refreshToken);
  const session = await db().deviceSession.findUnique({
    where: { refreshTokenHash: currentHash },
    include: { account: true },
  });
  if (!session) throw invalid();
  if (session.revokedAt || session.expiresAt <= new Date() || session.sessionVersion !== session.account.sessionVersion) {
    if (!session.revokedAt) {
      await db().deviceSession.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    throw invalid();
  }

  const next = mintRefreshSecret();
  const nextExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_S * 1000);
  const { count } = await db().deviceSession.updateMany({
    where: { id: session.id, refreshTokenHash: currentHash, revokedAt: null },
    data: {
      refreshTokenHash: next.refreshTokenHash,
      sessionVersion: session.account.sessionVersion,
      lastUsedAt: new Date(),
      ...(ip && ip !== "local" ? { lastIp: ip.slice(0, 64) } : {}),
      expiresAt: nextExpires,
    },
  });
  if (count !== 1) throw invalid();

  const { accessToken, expiresAt } = mintAccessToken(session.account, session.id);
  return {
    account: session.account,
    tokens: {
      sessionId: session.id,
      tokenType: "Bearer",
      accessToken,
      refreshToken: next.refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_S,
      expiresAt,
      refreshExpiresAt: nextExpires.toISOString(),
    },
  };
}

export type DeviceSessionView = {
  id: string;
  platform: string;
  deviceName: string;
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
  current: boolean;
};

export async function listDeviceSessions(account: Pick<Account, "id" | "sessionVersion">, currentSessionId: string | null): Promise<DeviceSessionView[]> {
  const rows = await db().deviceSession.findMany({
    where: {
      accountId: account.id,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      sessionVersion: account.sessionVersion,
    },
    orderBy: { lastUsedAt: "desc" },
    take: 50,
  });
  return rows.map((r) => ({
    id: r.id,
    platform: r.platform,
    deviceName: r.deviceName || (r.platform === "ios" ? "iPhone or iPad" : r.platform === "android" ? "Android phone" : "Web app"),
    lastUsedAt: r.lastUsedAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    current: r.id === currentSessionId,
  }));
}

export async function revokeDeviceSession(accountId: string, sessionId: string): Promise<boolean> {
  const { count } = await db().deviceSession.updateMany({
    where: { id: sessionId, accountId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count > 0;
}

export async function revokeAllDeviceSessions(accountId: string): Promise<number> {
  const { count } = await db().deviceSession.updateMany({
    where: { accountId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count;
}
