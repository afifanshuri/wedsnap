import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { HostUser, UserRole, WeddingEvent } from '@wedsnap/shared';
import { config } from '../config.js';
import { DEMO_HOST_USER_ID, type DataStore } from '../db/store.js';

export const DEMO_ADMIN_USER_ID = '00000000-0000-4000-8000-000000000002';

export function resolveUserRole(
  email: string,
  options?: { isDemoAdmin?: boolean; emailVerified?: boolean }
): UserRole {
  if (
    options?.isDemoAdmin &&
    !config.isProduction &&
    config.dbDriver === 'memory' &&
    config.authMode === 'local-dev'
  ) {
    return 'admin';
  }
  if (options?.emailVerified === false) {
    return 'couple';
  }
  const normalized = email.trim().toLowerCase();
  if (normalized && config.adminEmails.has(normalized)) {
    return 'admin';
  }
  return 'couple';
}

declare module 'fastify' {
  interface FastifyRequest {
    hostUser?: HostUser;
    hostEvent?: WeddingEvent;
  }
}

const scryptAsync = promisify(crypto.scrypt);
const MAX_AUTH_HEADER_BYTES = 4096;
const BEARER_REGEX = /^Bearer\s+(\S+)$/;
const CONTROL_CHAR_REGEX = /[\x00-\x1F\x7F]/;
const CLOCK_TOLERANCE_SEC = 5;
const JWKS_TTL_MS = 10 * 60 * 1000;
const DEV_TOKEN_TTL_SEC = 24 * 60 * 60;
const MAX_LOCAL_DEV_ACCOUNTS = 500;

interface JsonWebKeyWithMeta extends crypto.JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface JwksCache {
  keys: JsonWebKeyWithMeta[];
  fetchedAt: number;
}

let jwksCache: JwksCache | null = null;

function timingSafeEqualBuffers(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (Buffer.byteLength(authHeader, 'utf8') > MAX_AUTH_HEADER_BYTES) return null;
  if (CONTROL_CHAR_REGEX.test(authHeader)) return null;
  const match = BEARER_REGEX.exec(authHeader.trim());
  return match?.[1] ?? null;
}

async function fetchSupabaseJwks(forceRefresh = false): Promise<JsonWebKeyWithMeta[]> {
  if (!config.supabase.url) return [];
  const now = Date.now();
  if (!forceRefresh && jwksCache && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }

  const response = await fetch(`${config.supabase.url}/auth/v1/.well-known/jwks.json`, {
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) {
    throw new Error(`JWKS fetch failed with status ${response.status}`);
  }
  const body = (await response.json()) as { keys?: JsonWebKeyWithMeta[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache = { keys, fetchedAt: now };
  return keys;
}

function verifyAsymmetricJwtSignature(
  alg: 'ES256' | 'RS256',
  signingInput: Buffer,
  signature: Buffer,
  jwk: JsonWebKeyWithMeta
): boolean {
  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    if (alg === 'ES256') {
      return crypto.verify('sha256', signingInput, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature);
    }
    return crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  } catch {
    return false;
  }
}

interface SupabaseJwtPayload {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  aud?: unknown;
  iss?: unknown;
  exp?: unknown;
  nbf?: unknown;
  user_metadata?: { full_name?: unknown; name?: unknown } | null;
}

async function verifySupabaseJwt(token: string): Promise<HostUser | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;
  if (!headerSeg || !payloadSeg || !sigSeg) return null;

  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerSeg);
  const payload = decodeBase64UrlJson<SupabaseJwtPayload>(payloadSeg);
  if (!header || !payload) return null;

  const alg = typeof header.alg === 'string' ? header.alg : '';
  if (!alg || alg.toLowerCase() === 'none') return null;

  const signingInput = Buffer.from(`${headerSeg}.${payloadSeg}`, 'utf8');
  const signature = Buffer.from(sigSeg, 'base64url');
  if (signature.length === 0) return null;

  let signatureValid = false;

  if (alg === 'HS256') {
    if (!config.supabase.jwtSecret) return null;
    const expected = crypto.createHmac('sha256', config.supabase.jwtSecret).update(signingInput).digest();
    signatureValid = timingSafeEqualBuffers(signature, expected);
  } else if (alg === 'ES256' || alg === 'RS256') {
    if (!config.supabase.url) return null;
    const kid = typeof header.kid === 'string' ? header.kid : undefined;
    try {
      let keys = await fetchSupabaseJwks(false);
      let candidates = kid ? keys.filter((k) => k.kid === kid) : keys;
      if (candidates.length === 0 && kid) {
        keys = await fetchSupabaseJwks(true);
        candidates = keys.filter((k) => k.kid === kid);
      }
      signatureValid = candidates.some((jwk) =>
        verifyAsymmetricJwtSignature(alg, signingInput, signature, jwk)
      );
    } catch {
      return null;
    }
  } else {
    return null;
  }

  if (!signatureValid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
  if (nowSec > payload.exp + CLOCK_TOLERANCE_SEC) return null;
  if (typeof payload.nbf === 'number' && nowSec + CLOCK_TOLERANCE_SEC < payload.nbf) return null;

  const audValid =
    payload.aud === 'authenticated' ||
    (Array.isArray(payload.aud) && payload.aud.includes('authenticated'));
  if (!audValid) return null;

  if (config.supabase.url) {
    const expectedIss = `${config.supabase.url}/auth/v1`;
    if (payload.iss !== expectedIss) return null;
  }

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!sub) return null;

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const metaName =
    (typeof payload.user_metadata?.full_name === 'string' && payload.user_metadata.full_name.trim()) ||
    (typeof payload.user_metadata?.name === 'string' && payload.user_metadata.name.trim()) ||
    '';
  const name = metaName || (email ? email.split('@')[0] : 'Couple Host');

  const role = resolveUserRole(email, {
    emailVerified: payload.email_verified !== false,
  });

  return {
    id: sub,
    email,
    name,
    role,
    provider: 'supabase',
  };
}

interface DevTokenPayload {
  sub: string;
  email: string;
  name: string;
  iat: number;
  exp: number;
}

export function signLocalDevToken(user: Pick<HostUser, 'id' | 'email' | 'name'>): string {
  if (config.isProduction || config.authMode !== 'local-dev' || !config.devAuthSecret) {
    throw new Error('Local dev token signing is disabled');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const payload: DevTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    iat: nowSec,
    exp: nowSec + DEV_TOKEN_TTL_SEC,
  };
  const payloadSeg = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigSeg = crypto
    .createHmac('sha256', config.devAuthSecret)
    .update(payloadSeg)
    .digest('base64url');
  return `${payloadSeg}.${sigSeg}`;
}

function verifyLocalDevToken(token: string): HostUser | null {
  if (config.isProduction || config.authMode !== 'local-dev' || !config.devAuthSecret) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadSeg, sigSeg] = parts;
  if (!payloadSeg || !sigSeg) return null;

  const expected = crypto.createHmac('sha256', config.devAuthSecret).update(payloadSeg).digest();
  const actual = Buffer.from(sigSeg, 'base64url');
  if (!timingSafeEqualBuffers(actual, expected)) return null;

  const payload = decodeBase64UrlJson<DevTokenPayload>(payloadSeg);
  if (!payload) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || nowSec > payload.exp + CLOCK_TOLERANCE_SEC) return null;
  if (typeof payload.sub !== 'string' || !payload.sub.trim()) return null;

  const id = payload.sub.trim();
  const email = typeof payload.email === 'string' ? payload.email : '';
  const name = typeof payload.name === 'string' ? payload.name : 'Couple Host';

  return {
    id,
    email,
    name,
    role: resolveUserRole(email, { isDemoAdmin: id === DEMO_ADMIN_USER_ID }),
    provider: 'local-dev',
  };
}

export async function verifyHostToken(token: string): Promise<HostUser | null> {
  if (config.authMode === 'supabase') {
    return verifySupabaseJwt(token);
  }
  if (!config.isProduction && config.authMode === 'local-dev') {
    return verifyLocalDevToken(token);
  }
  return null;
}

interface StoredDevUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string | null;
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [saltHex, keyHex] = storedHash.split(':');
  if (!saltHex || !keyHex) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(keyHex, 'hex');
  const derived = (await scryptAsync(password, salt, expected.length)) as Buffer;
  return timingSafeEqualBuffers(derived, expected);
}

/**
 * In-memory dev-only couple account store.
 * Never instantiated or registered in production.
 */
export class LocalDevAuthStore {
  private usersByEmail = new Map<string, StoredDevUser>();

  constructor() {
    if (config.isProduction || config.authMode !== 'local-dev') {
      throw new Error('LocalDevAuthStore cannot be initialized outside local-dev mode');
    }

    // Seed demo couple owning maya-and-liam (no hardcoded password; accessible via POST /api/auth/demo)
    this.usersByEmail.set('demo@wedsnap.app', {
      id: DEMO_HOST_USER_ID,
      email: 'demo@wedsnap.app',
      name: 'Maya & Liam',
      passwordHash: null,
    });

    // Seed dev-only platform admin (no hardcoded password; accessible via POST /api/auth/demo-admin)
    this.usersByEmail.set('demo-admin@wedsnap.local', {
      id: DEMO_ADMIN_USER_ID,
      email: 'demo-admin@wedsnap.local',
      name: 'Platform Admin',
      passwordHash: null,
    });
  }

  async register(email: string, password: string, name: string): Promise<{ user: HostUser; accessToken: string }> {
    const normalized = email.trim().toLowerCase();
    if (this.usersByEmail.has(normalized)) {
      throw new Error('ACCOUNT_EXISTS');
    }
    if (this.usersByEmail.size >= MAX_LOCAL_DEV_ACCOUNTS) {
      throw new Error('DEV_ACCOUNT_LIMIT');
    }

    const passwordHash = await hashPassword(password);
    const record: StoredDevUser = {
      id: crypto.randomUUID(),
      email: normalized,
      name: name.trim(),
      passwordHash,
    };
    this.usersByEmail.set(normalized, record);

    const user: HostUser = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: resolveUserRole(record.email),
      provider: 'local-dev',
    };
    return { user, accessToken: signLocalDevToken(user) };
  }

  async login(email: string, password: string): Promise<{ user: HostUser; accessToken: string } | null> {
    const normalized = email.trim().toLowerCase();
    const record = this.usersByEmail.get(normalized);
    if (!record || !record.passwordHash) {
      // Perform dummy scrypt to keep response timing consistent
      await hashPassword(password);
      return null;
    }

    const valid = await verifyPassword(password, record.passwordHash);
    if (!valid) return null;

    const user: HostUser = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: resolveUserRole(record.email),
      provider: 'local-dev',
    };
    return { user, accessToken: signLocalDevToken(user) };
  }

  getDemoSession(): { user: HostUser; accessToken: string } {
    const demo = this.usersByEmail.get('demo@wedsnap.app')!;
    const user: HostUser = {
      id: demo.id,
      email: demo.email,
      name: demo.name,
      role: resolveUserRole(demo.email),
      provider: 'local-dev',
    };
    return { user, accessToken: signLocalDevToken(user) };
  }

  getDemoAdminSession(): { user: HostUser; accessToken: string } {
    const admin = this.usersByEmail.get('demo-admin@wedsnap.local')!;
    const user: HostUser = {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: resolveUserRole(admin.email, { isDemoAdmin: true }),
      provider: 'local-dev',
    };
    return { user, accessToken: signLocalDevToken(user) };
  }
}

export function createRequireAuth(): preHandlerHookHandler {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      return reply.status(401).send({ error: 'Authentication required' });
    }

    const user = await verifyHostToken(token);
    if (!user) {
      return reply.status(401).send({ error: 'Invalid or expired authentication token' });
    }

    request.hostUser = user;
  };
}

export function createOptionalAuth(): preHandlerHookHandler {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.headers.authorization) return;
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      return reply.status(401).send({ error: 'Invalid authentication header' });
    }

    const user = await verifyHostToken(token);
    if (!user) {
      return reply.status(401).send({ error: 'Invalid or expired authentication token' });
    }

    request.hostUser = user;
  };
}

export function createRequireHostAuth(store: DataStore): preHandlerHookHandler {
  const requireAuth = createRequireAuth();

  return async (request: FastifyRequest, reply: FastifyReply) => {
    await requireAuth.call(request.server, request, reply, () => {});
    if (reply.sent || !request.hostUser) return;

    const params = request.params as { slug?: string } | undefined;
    const slug = params?.slug;
    if (!slug) {
      return reply.status(400).send({ error: 'Event slug is required' });
    }

    const event = await store.getEventBySlug(slug);
    if (!event) {
      return reply.status(404).send({ error: 'Wedding event not found' });
    }

    if (!event.hostUserId || event.hostUserId !== request.hostUser.id) {
      return reply.status(403).send({ error: 'You do not have permission to manage this event' });
    }

    request.hostEvent = event;
  };
}

export function createRequireAdminAuth(): preHandlerHookHandler {
  const requireAuth = createRequireAuth();

  return async (request: FastifyRequest, reply: FastifyReply) => {
    await requireAuth.call(request.server, request, reply, () => {});
    if (reply.sent || !request.hostUser) return;

    if (request.hostUser.role !== 'admin') {
      request.log.warn(
        {
          audit: true,
          action: 'admin.access.denied',
          actorId: request.hostUser.id,
          method: request.method,
          route: request.routeOptions?.url ?? request.url,
          ip: request.ip,
          reqId: request.id,
        },
        'Non-admin user denied access to admin route'
      );
      return reply.status(403).send({ error: 'Admin access required' });
    }
  };
}
