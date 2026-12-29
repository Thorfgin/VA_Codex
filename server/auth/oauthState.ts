import crypto from 'node:crypto';
import type { Request } from 'express';

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'codex_session';
export const AUTH_NOTICE_COOKIE_NAME = 'codex_auth_notice';

const STATE_TTL_MS = 10 * 60 * 1000;
const HANDOFF_TTL_MS = 60 * 1000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const globalSecretStore = globalThis as typeof globalThis & {
  __codexFallbackSecret?: string;
  __codexWarnedSecret?: boolean;
};

function getSigningSecret(): string {
  const dedicated = process.env['AUTH_SESSION_SECRET']?.trim();
  if (dedicated) return dedicated;

  if (!globalSecretStore.__codexWarnedSecret) {
    globalSecretStore.__codexWarnedSecret = true;
    console.warn(
      'AUTH_SESSION_SECRET is not set; falling back to GOOGLE_CLIENT_SECRET or an ephemeral secret. Set AUTH_SESSION_SECRET in environment variables for stable, isolated signing.'
    );
  }

  const oauthFallback = process.env['GOOGLE_CLIENT_SECRET']?.trim();
  if (oauthFallback) return oauthFallback;

  if (!globalSecretStore.__codexFallbackSecret) {
    globalSecretStore.__codexFallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalSecretStore.__codexFallbackSecret;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacSign(data: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(data, 'utf8')
    .digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function getAppUrl(req?: Request): string {
  const envAppUrl = process.env['APP_URL']?.trim();
  if (envAppUrl) {
    return envAppUrl.replace(/\/+$/, '');
  }

  if (req) {
    const forwardedHost = req.headers['x-forwarded-host'];
    const rawHost = Array.isArray(forwardedHost)
      ? forwardedHost[0]
      : forwardedHost || req.headers.host;
    if (rawHost) {
      const forwardedProto = req.headers['x-forwarded-proto'];
      const proto = Array.isArray(forwardedProto)
        ? forwardedProto[0]
        : forwardedProto || (rawHost.startsWith('localhost') ? 'http' : 'https');
      return `${proto}://${rawHost}`.replace(/\/+$/, '');
    }
  }

  const vercelUrl = process.env['VERCEL_URL']?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl}`.replace(/\/+$/, '');
  }

  return 'http://localhost:3000';
}

export function getExpectedOrigin(req: Request): string {
  return new URL(getAppUrl(req)).origin;
}

export function isAllowedRequestOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin(req);
}

export function getRedirectUri(req: Request, callbackPath = '/auth/callback'): string {
  return `${getAppUrl(req)}${callbackPath}`;
}

export function createSignedOAuthState(providerId: string): {
  state: string;
  nonce: string;
} {
  const nonce = crypto.randomBytes(32).toString('hex');
  const payload = Buffer.from(
    JSON.stringify({
      p: providerId,
      nh: sha256Hex(nonce),
      exp: Date.now() + STATE_TTL_MS,
      jti: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = hmacSign(payload);
  return { state: `${payload}.${sig}`, nonce };
}

export function verifySignedOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; providerId?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const dotIdx = incomingState.indexOf('.');
  if (dotIdx <= 0) return { valid: false };

  const payload = incomingState.slice(0, dotIdx);
  const sig = incomingState.slice(dotIdx + 1);
  if (!safeEqual(sig, hmacSign(payload))) return { valid: false };

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { p?: string; nh?: string; exp?: number };
    if (!decoded.p || !decoded.nh || !decoded.exp) return { valid: false };
    if (decoded.exp <= Date.now()) return { valid: false };
    if (!safeEqual(decoded.nh, sha256Hex(cookieNonce))) return { valid: false };
    return { valid: true, providerId: decoded.p };
  } catch {
    return { valid: false };
  }
}

export function signSessionId(sessionId: string): string {
  return `${sessionId}.${hmacSign(sessionId)}`;
}

export function verifySignedSessionCookie(rawCookie: string | undefined): string | null {
  if (!rawCookie) return null;
  const dotIdx = rawCookie.indexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!safeEqual(sig, hmacSign(sessionId))) return null;
  return sessionId;
}

export function signSessionHandoff(sessionId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sid: sessionId,
      exp: Date.now() + HANDOFF_TTL_MS,
      jti: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  return `${payload}.${hmacSign(`handoff:${payload}`)}`;
}

export function verifySessionHandoff(rawToken: string | undefined): string | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = rawToken.slice(0, dotIdx);
  const sig = rawToken.slice(dotIdx + 1);
  if (!safeEqual(sig, hmacSign(`handoff:${payload}`))) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { sid?: string; exp?: number };
    if (!decoded.sid || !/^[a-f0-9]{64}$/.test(decoded.sid)) return null;
    if (!decoded.exp || decoded.exp <= Date.now()) return null;
    return decoded.sid;
  } catch {
    return null;
  }
}

export function signNoticePayload(notice: {
  status: string;
  email: string;
  name: string;
}): string {
  const payload = Buffer.from(
    JSON.stringify({ ...notice, exp: Date.now() + 5 * 60 * 1000 }),
    'utf8'
  ).toString('base64url');
  return `${payload}.${hmacSign(payload)}`;
}

export function verifyNoticePayload(
  rawCookie: string | undefined
): { status: string; email: string; name: string } | null {
  if (!rawCookie) return null;
  const dotIdx = rawCookie.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!safeEqual(sig, hmacSign(payload))) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { status?: string; email?: string; name?: string; exp?: number };
    if (!parsed.status || !parsed.email || !parsed.name || !parsed.exp) return null;
    if (parsed.exp <= Date.now()) return null;
    return { status: parsed.status, email: parsed.email, name: parsed.name };
  } catch {
    return null;
  }
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  handoffToken?: string
): string {
  const payload = success
    ? handoffToken
      ? { type: 'OAUTH_AUTH_SUCCESS', handoff: handoffToken }
      : { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication complete. This window will close automatically.'
    : 'Authentication could not be completed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Codex Sign-In</title></head>
  <body style="font-family: sans-serif; padding: 24px; color: #1C1917; background: #FAF9F7;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
