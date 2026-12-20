import crypto from 'node:crypto';
import type { PermissionKey, RolePermissionsMatrix } from './types.js';

export interface SessionPayload {
  sub: number;
  uname: string;
  role: string;
  iat: number;
  exp: number;
}

const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
let cachedSecret: string | null = null;

export function setAuthSecret(secret: string): void {
  if (secret && secret.length >= 32) {
    cachedSecret = secret;
  }
}

function getSigningSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (cachedSecret) return cachedSecret;
  cachedSecret = crypto.randomBytes(48).toString('base64url');
  return cachedSecret;
}

export function resetCachedAuthSecret(): void {
  cachedSecret = null;
}

export function signSessionToken(user: { id: number; username: string; role: string }): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: user.id,
    uname: user.username,
    role: user.role,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload || typeof payload.sub !== 'number' || typeof payload.exp !== 'number') return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function hasUserPermission(
  matrix: RolePermissionsMatrix,
  role: string,
  key: PermissionKey
): boolean {
  const perms = matrix?.[role];
  if (!perms) return role === 'CEO';
  return Boolean(perms[key]);
}
