import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const ENV_AUTH_SECRET = process.env.AUTH_SECRET?.trim() || '';
export const AUTH_SECRET =
  ENV_AUTH_SECRET.length >= 16 ? ENV_AUTH_SECRET : crypto.randomBytes(32).toString('hex');

export const ADMIN_SESSION_COOKIE = 'aurelia_admin_session';
export const ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeAndValidateEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return null;
  if (!EMAIL_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function validateStrongPassword(password: unknown): { valid: boolean; error?: string } {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password must be a text string.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one uppercase letter.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one lowercase letter.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one number.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one special character (e.g., !@#$%).' };
  }
  return { valid: true };
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function setAdminSessionCookie(res: Response, rawToken: string): void {
  const maxAgeSeconds = Math.floor(ADMIN_SESSION_TTL_MS / 1000);
  const cookieValue = `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(
    rawToken,
  )}; Path=/api/admin; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
  res.append('Set-Cookie', cookieValue);
}

export function clearAdminSessionCookie(res: Response): void {
  const cookieValue = `${ADMIN_SESSION_COOKIE}=; Path=/api/admin; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  res.append('Set-Cookie', cookieValue);
}

export function verifyAdminCsrf(req: Request): { ok: boolean; error?: string } {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const secFetchSite = req.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return { ok: false, error: 'Cross-site administrative request rejected.' };
  }

  const origin = req.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim().toLowerCase();
      if (!expectedHost || originHost !== expectedHost) {
        return { ok: false, error: 'Cross-origin administrative request rejected.' };
      }
    } catch {
      return { ok: false, error: 'Invalid request origin header.' };
    }
  }

  return { ok: true };
}

export function signCustomerJwtLikeToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, role: 'customer', iat: Date.now() }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyCustomerJwtLikeToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid?: string;
      role?: string;
    };
    if (!decoded.uid || decoded.role !== 'customer') return null;
    return decoded.uid;
  } catch {
    return null;
  }
}

export function isCustomerTokenPresented(req: Request): boolean {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  if (!bearer) return false;
  if (bearer.startsWith('local-cust:')) return true;
  return verifyCustomerJwtLikeToken(bearer) !== null;
}
