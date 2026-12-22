import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type {
  MediaKind,
  PresignedPosterUpload,
  PresignedThemeAssetResponse,
  PresignedUploadResponse,
  ThemeAssetSlot,
} from '@wedsnap/shared';
import { config } from '../config.js';

export const MIME_TO_EXT: Readonly<Record<string, string>> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'video/webm': '.webm',
  'video/mp4': '.mp4',
  'audio/webm': '.webm',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
  'audio/aac': '.aac',
};

const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const INLINE_CONTENT_DISPOSITION = 'inline';
const PRESIGN_EXPIRES_SECONDS = 300;

export interface PresignParams {
  eventId: string;
  mediaKind: MediaKind;
  contentType: string;
  sizeBytes: number;
  includePoster?: boolean;
  posterContentType?: string;
  posterSizeBytes?: number;
}

export interface PresignThemeAssetParams {
  eventId: string;
  slot: ThemeAssetSlot;
  contentType: string;
  sizeBytes: number;
}

export interface HeadObjectResult {
  contentLength: number;
  contentType?: string;
}

export interface ObjectStorage {
  createPresignedUpload(params: PresignParams): Promise<PresignedUploadResponse>;
  createPresignedThemeAssetUpload(
    params: PresignThemeAssetParams
  ): Promise<PresignedThemeAssetResponse>;
  headObject(objectKey: string): Promise<HeadObjectResult | null>;
  deleteObject(objectKey: string): Promise<void>;
  getPublicUrl(objectKey: string): string;
  saveLocalObject?(objectKey: string, data: Buffer): Promise<void>;
}

export async function verifyUploadedObject(
  storage: ObjectStorage,
  objectKey: string,
  allowedMimes: readonly string[],
  maxBytes: number,
  label: string
): Promise<string | null> {
  const head = await storage.headObject(objectKey);
  if (!head) {
    return `Uploaded ${label} not found in storage`;
  }
  if (head.contentLength <= 0 || head.contentLength > maxBytes) {
    return `Uploaded ${label} size is outside allowed bounds`;
  }
  if (!head.contentType) {
    if (config.storageDriver === 's3') {
      return `Uploaded ${label} is missing content type metadata`;
    }
    return null;
  }
  const normalized = head.contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  const expectedExt = MIME_TO_EXT[normalized];
  if (!allowedMimes.includes(normalized) || !expectedExt || !objectKey.endsWith(expectedExt)) {
    return `Uploaded ${label} content type does not match allowed format`;
  }
  return null;
}

function extensionForMime(contentType: string): string {
  const normalized = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  const ext = MIME_TO_EXT[normalized];
  if (!ext) {
    throw new Error(`Unsupported MIME type: ${contentType}`);
  }
  return ext;
}

function buildObjectKey(eventId: string, mediaKind: MediaKind, photoId: string, contentType: string): string {
  return `events/${eventId}/${mediaKind}/${photoId}${extensionForMime(contentType)}`;
}

function buildPosterKey(eventId: string, photoId: string, posterContentType: string): string {
  return `events/${eventId}/video/${photoId}.poster${extensionForMime(posterContentType)}`;
}

function buildThemeAssetKey(eventId: string, assetId: string, contentType: string): string {
  return `events/${eventId}/theme/${assetId}${extensionForMime(contentType)}`;
}

class LocalObjectStorage implements ObjectStorage {
  private readonly rootDir = path.resolve(config.localUploadDir);

  private resolveSafePath(objectKey: string): string {
    const normalized = path.normalize(objectKey).replace(/^(\.\.(\/|\\|$))+/, '');
    const targetPath = path.resolve(this.rootDir, normalized);
    if (!targetPath.startsWith(this.rootDir + path.sep)) {
      throw new Error('Invalid object key path');
    }
    return targetPath;
  }

  async createPresignedUpload(params: PresignParams): Promise<PresignedUploadResponse> {
    const photoId = crypto.randomUUID();
    const objectKey = buildObjectKey(params.eventId, params.mediaKind, photoId, params.contentType);

    let posterUpload: PresignedPosterUpload | undefined;
    if (
      params.includePoster &&
      params.mediaKind === 'video' &&
      params.posterContentType &&
      params.posterSizeBytes
    ) {
      const posterKey = buildPosterKey(params.eventId, photoId, params.posterContentType);
      posterUpload = {
        posterKey,
        uploadUrl: `${config.publicApiUrl}/api/uploads/local/${encodeURIComponent(posterKey)}`,
        publicUrl: this.getPublicUrl(posterKey),
        method: 'PUT',
        headers: {
          'Content-Type': params.posterContentType,
        },
      };
    }

    return {
      photoId,
      mediaKind: params.mediaKind,
      objectKey,
      uploadUrl: `${config.publicApiUrl}/api/uploads/local/${encodeURIComponent(objectKey)}`,
      publicUrl: this.getPublicUrl(objectKey),
      method: 'PUT',
      headers: {
        'Content-Type': params.contentType,
      },
      expiresInSeconds: PRESIGN_EXPIRES_SECONDS,
      ...(posterUpload ? { posterUpload } : {}),
    };
  }

  async createPresignedThemeAssetUpload(
    params: PresignThemeAssetParams
  ): Promise<PresignedThemeAssetResponse> {
    const assetId = crypto.randomUUID();
    const objectKey = buildThemeAssetKey(params.eventId, assetId, params.contentType);

    return {
      assetId,
      slot: params.slot,
      objectKey,
      uploadUrl: `${config.publicApiUrl}/api/uploads/local/${encodeURIComponent(objectKey)}`,
      publicUrl: this.getPublicUrl(objectKey),
      method: 'PUT',
      headers: {
        'Content-Type': params.contentType,
      },
      expiresInSeconds: PRESIGN_EXPIRES_SECONDS,
    };
  }

  async headObject(objectKey: string): Promise<HeadObjectResult | null> {
    try {
      const targetPath = this.resolveSafePath(objectKey);
      const stat = await fs.stat(targetPath);
      if (!stat.isFile()) return null;
      return { contentLength: stat.size };
    } catch (err) {
      if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'ENOENT') {
        return null;
      }
      if (err instanceof Error && err.message === 'Invalid object key path') {
        return null;
      }
      throw err;
    }
  }

  async deleteObject(objectKey: string): Promise<void> {
    try {
      const targetPath = this.resolveSafePath(objectKey);
      await fs.rm(targetPath, { force: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'Invalid object key path') {
        return;
      }
      throw err;
    }
  }

  getPublicUrl(objectKey: string): string {
    return `${config.publicApiUrl}/uploads/${objectKey}`;
  }

  async saveLocalObject(objectKey: string, data: Buffer): Promise<void> {
    const targetPath = this.resolveSafePath(objectKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, data);
  }
}

class S3ObjectStorage implements ObjectStorage {
  private client: S3Client;

  constructor() {
    this.client = new S3Client({
      region: config.s3.region,
      endpoint: config.s3.endpoint,
      forcePathStyle: config.s3.forcePathStyle,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: config.s3.accessKeyId,
        secretAccessKey: config.s3.secretAccessKey,
      },
    });
  }

  private async signPutObject(
    objectKey: string,
    contentType: string,
    sizeBytes: number
  ): Promise<{ uploadUrl: string; headers: Record<string, string> }> {
    const command = new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: objectKey,
      ContentType: contentType,
      ContentLength: sizeBytes,
      CacheControl: IMMUTABLE_CACHE_CONTROL,
      ContentDisposition: INLINE_CONTENT_DISPOSITION,
    });

    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: PRESIGN_EXPIRES_SECONDS,
    });

    return {
      uploadUrl,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': IMMUTABLE_CACHE_CONTROL,
        'Content-Disposition': INLINE_CONTENT_DISPOSITION,
      },
    };
  }

  async createPresignedUpload(params: PresignParams): Promise<PresignedUploadResponse> {
    const photoId = crypto.randomUUID();
    const objectKey = buildObjectKey(params.eventId, params.mediaKind, photoId, params.contentType);
    const primary = await this.signPutObject(objectKey, params.contentType, params.sizeBytes);

    let posterUpload: PresignedPosterUpload | undefined;
    if (
      params.includePoster &&
      params.mediaKind === 'video' &&
      params.posterContentType &&
      params.posterSizeBytes
    ) {
      const posterKey = buildPosterKey(params.eventId, photoId, params.posterContentType);
      const signedPoster = await this.signPutObject(
        posterKey,
        params.posterContentType,
        params.posterSizeBytes
      );
      posterUpload = {
        posterKey,
        uploadUrl: signedPoster.uploadUrl,
        publicUrl: this.getPublicUrl(posterKey),
        method: 'PUT',
        headers: signedPoster.headers,
      };
    }

    return {
      photoId,
      mediaKind: params.mediaKind,
      objectKey,
      uploadUrl: primary.uploadUrl,
      publicUrl: this.getPublicUrl(objectKey),
      method: 'PUT',
      headers: primary.headers,
      expiresInSeconds: PRESIGN_EXPIRES_SECONDS,
      ...(posterUpload ? { posterUpload } : {}),
    };
  }

  async createPresignedThemeAssetUpload(
    params: PresignThemeAssetParams
  ): Promise<PresignedThemeAssetResponse> {
    const assetId = crypto.randomUUID();
    const objectKey = buildThemeAssetKey(params.eventId, assetId, params.contentType);
    const signed = await this.signPutObject(objectKey, params.contentType, params.sizeBytes);

    return {
      assetId,
      slot: params.slot,
      objectKey,
      uploadUrl: signed.uploadUrl,
      publicUrl: this.getPublicUrl(objectKey),
      method: 'PUT',
      headers: signed.headers,
      expiresInSeconds: PRESIGN_EXPIRES_SECONDS,
    };
  }

  async headObject(objectKey: string): Promise<HeadObjectResult | null> {
    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: config.s3.bucket,
          Key: objectKey,
        })
      );
      return {
        contentLength: Number(response.ContentLength ?? 0),
        contentType: response.ContentType,
      };
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null && '$metadata' in err
          ? (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
          : undefined;
      const name = err instanceof Error ? err.name : '';
      if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
        return null;
      }
      throw err;
    }
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: config.s3.bucket,
        Key: objectKey,
      })
    );
  }

  getPublicUrl(objectKey: string): string {
    const base = config.s3.publicBaseUrl.replace(/\/+$/, '');
    return `${base}/${objectKey}`;
  }
}

export function createObjectStorage(): ObjectStorage {
  if (config.storageDriver === 's3') {
    return new S3ObjectStorage();
  }
  return new LocalObjectStorage();
}
