import crypto from 'crypto';

export interface AdminSessionPayload {
  sub: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface BrazilDateInfo {
  dateStr: string;      // YYYY-MM-DD (America/Sao_Paulo)
  monthStr: string;     // YYYY-MM (America/Sao_Paulo)
  weekStartStr: string; // YYYY-MM-DD Monday of current week
  prevMonthEndStr: string; // YYYY-MM-DD first day of current month (exclusive bound for prior months)
}

declare global {
  var _aaAdminSessionSecret: string | undefined;
  var _aaRevokedAdminJtis: Map<string, number> | undefined;
}

function getSessionSecret(): string {
  const fromEnv = process.env.ADMIN_SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    return fromEnv;
  }
  if (!global._aaAdminSessionSecret) {
    global._aaAdminSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return global._aaAdminSessionSecret;
}

function getRevokedJtis(): Map<string, number> {
  if (!global._aaRevokedAdminJtis) {
    global._aaRevokedAdminJtis = new Map<string, number>();
  }
  return global._aaRevokedAdminJtis;
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(
    process.env.ADMIN_USERNAME?.trim() && process.env.ADMIN_PASSWORD?.trim()
  );
}

export function getEnvAdminCredentials(): {
  username: string;
  password: string;
} | null {
  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!username || !password) {
    return null;
  }
  return { username, password };
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function constantTimeEqualString(a: string, b: string): boolean {
  const bufA = sha256Buffer(a);
  const bufB = sha256Buffer(b);
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyEnvAdminCredentials(
  username: string,
  password: string
): boolean {
  const envCreds = getEnvAdminCredentials();
  if (!envCreds) return false;
  const userMatches = constantTimeEqualString(username.trim(), envCreds.username);
  const passMatches = constantTimeEqualString(password, envCreds.password);
  return userMatches && passMatches;
}

export function hashPasswordScrypt(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPasswordScrypt(
  password: string,
  storedHash: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex || !/^[a-f0-9]+$/i.test(keyHex)) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, expectedBuf.length, (err, derivedKey) => {
      if (err || derivedKey.length !== expectedBuf.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
    });
  });
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signTokenSegment(segment: string): string {
  return base64UrlEncode(
    crypto.createHmac('sha256', getSessionSecret()).update(segment).digest()
  );
}

export function issueAdminSessionToken(
  username: string,
  ttlSeconds = 8 * 3600
): { token: string; expires_at: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + ttlSeconds;
  const payload: AdminSessionPayload = {
    sub: username,
    iat: nowSec,
    exp: expSec,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signTokenSegment(encodedPayload);
  return {
    token: `${encodedPayload}.${signature}`,
    expires_at: new Date(expSec * 1000).toISOString(),
  };
}

export function verifyAdminSessionToken(
  token: string | undefined | null
): AdminSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = signTokenSegment(encodedPayload);
  const bufProvided = Buffer.from(providedSig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (
    bufProvided.length !== bufExpected.length ||
    !crypto.timingSafeEqual(bufProvided, bufExpected)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as AdminSessionPayload;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.jti !== 'string'
    ) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec >= parsed.exp) {
      return null;
    }
    const revoked = getRevokedJtis();
    const revokedUntil = revoked.get(parsed.jti);
    if (revokedUntil && revokedUntil > nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function revokeAdminSessionToken(
  token: string | undefined | null
): void {
  const payload = verifyAdminSessionToken(token);
  if (!payload) return;
  const revoked = getRevokedJtis();
  const nowSec = Math.floor(Date.now() / 1000);
  if (revoked.size > 1000) {
    for (const [key, exp] of revoked.entries()) {
      if (exp <= nowSec) revoked.delete(key);
    }
  }
  revoked.set(payload.jti, payload.exp);
}

export function createAnonymizedVisitorKey(
  dateStr: string,
  rawIdentifier: string
): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${dateStr}:${rawIdentifier}`)
    .digest('hex')
    .slice(0, 32);
}

export function getBrazilDateInfo(now = new Date()): BrazilDateInfo {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateStr = formatter.format(now); // YYYY-MM-DD
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = utcDate.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const weekStartUtc = new Date(utcDate);
  weekStartUtc.setUTCDate(utcDate.getUTCDate() + diffToMonday);

  const fmtUtc = (dt: Date) =>
    `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;

  return {
    dateStr,
    monthStr: dateStr.slice(0, 7),
    weekStartStr: fmtUtc(weekStartUtc),
    prevMonthEndStr: `${dateStr.slice(0, 7)}-01`,
  };
}
