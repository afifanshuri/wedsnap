import crypto from 'node:crypto';
import type { MediaKind } from '@wedsnap/shared';

export interface UploadTokenPayload {
  eventId: string;
  objectKey: string;
  posterObjectKey?: string | null;
  mediaType: MediaKind;
  exp: number;
}

export interface ExpectedUploadTokenClaims {
  eventId: string;
  objectKey: string;
  posterObjectKey?: string | null;
  mediaType: MediaKind;
}

/**
 * Signs an HMAC-SHA256 upload token binding a presigned upload's target keys and media type.
 */
export function signUploadToken(payload: UploadTokenPayload, secret: string): string {
  const normalizedPayload: UploadTokenPayload = {
    eventId: payload.eventId,
    objectKey: payload.objectKey,
    posterObjectKey: payload.posterObjectKey ?? null,
    mediaType: payload.mediaType,
    exp: payload.exp,
  };
  const encodedPayload = Buffer.from(JSON.stringify(normalizedPayload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies an HMAC-SHA256 upload token against expected claims and expiration.
 */
export function verifyUploadToken(
  token: string,
  expected: ExpectedUploadTokenClaims,
  secret: string
): boolean {
  if (!secret || typeof token !== 'string') {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) {
    return false;
  }

  const expectedSig = crypto.createHmac('sha256', secret).update(encodedPayload).digest();
  const providedSigBuf = Buffer.from(providedSig, 'base64url');
  if (providedSigBuf.length !== expectedSig.length) {
    return false;
  }

  if (!crypto.timingSafeEqual(providedSigBuf, expectedSig)) {
    return false;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return false;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return false;
  }

  const record = parsed as Record<string, unknown>;
  if (typeof record.exp !== 'number' || !Number.isFinite(record.exp) || record.exp <= Date.now()) {
    return false;
  }

  if (
    record.eventId !== expected.eventId ||
    record.objectKey !== expected.objectKey ||
    (record.posterObjectKey ?? null) !== (expected.posterObjectKey ?? null) ||
    record.mediaType !== expected.mediaType
  ) {
    return false;
  }

  return true;
}
