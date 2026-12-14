import { z } from 'zod';

export const createEventSchema = z.object({
  title: z.string().trim().min(2).max(120),
  coupleNames: z.string().trim().min(2).max(120),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  location: z.string().trim().max(160).optional().default(''),
  welcomeMessage: z.string().trim().max(500).optional().default(''),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens')
    .min(3)
    .max(60)
    .optional(),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;

export interface WeddingEvent {
  id: string;
  slug: string;
  title: string;
  coupleNames: string;
  eventDate: string;
  location: string;
  welcomeMessage: string;
  photoCount: number;
  createdAt: string;
}

export const MEDIA_KINDS = ['polaroid', 'photobooth', 'video'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/webm',
  'video/mp4',
] as const;

export const ALLOWED_POSTER_MIME_TYPES = [
  'image/jpeg',
  'image/webp',
] as const;

export const ALLOWED_MEDIA_MIME_TYPES = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  ...ALLOWED_VIDEO_MIME_TYPES,
] as const;

export const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB (polaroid & photobooth)
export const MAX_VIDEO_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB (hard cap for VHS clips)
export const MAX_POSTER_UPLOAD_BYTES = 1 * 1024 * 1024; // 1 MB (video thumbnail frame)
export const DEFAULT_VIDEO_DURATION_MS = 15_000; // 15s UX default
export const MAX_VIDEO_DURATION_MS = 30_000; // 30s hard server cap

// Backward-compatible alias for existing image callers
export const MAX_UPLOAD_BYTES = MAX_IMAGE_UPLOAD_BYTES;

export const presignUploadSchema = z
  .object({
    filename: z.string().trim().min(1).max(200),
    mediaKind: z.enum(MEDIA_KINDS).optional().default('polaroid'),
    contentType: z.enum(ALLOWED_MEDIA_MIME_TYPES),
    sizeBytes: z.number().int().positive().max(MAX_VIDEO_UPLOAD_BYTES),
    guestName: z.string().trim().min(1).max(80).default('Wedding Guest'),
    caption: z.string().trim().max(280).optional().default(''),
    includePoster: z.boolean().optional().default(false),
    posterContentType: z.enum(ALLOWED_POSTER_MIME_TYPES).optional(),
    posterSizeBytes: z.number().int().positive().max(MAX_POSTER_UPLOAD_BYTES).optional(),
  })
  .superRefine((data, ctx) => {
    const isVideo = data.mediaKind === 'video';
    const allowedMimes: readonly string[] = isVideo
      ? ALLOWED_VIDEO_MIME_TYPES
      : ALLOWED_IMAGE_MIME_TYPES;

    if (!allowedMimes.includes(data.contentType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contentType'],
        message: `Content type ${data.contentType} is not allowed for mediaKind "${data.mediaKind}"`,
      });
    }

    const maxBytes = isVideo ? MAX_VIDEO_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
    if (data.sizeBytes > maxBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sizeBytes'],
        message: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit for ${data.mediaKind}`,
      });
    }

    if (data.includePoster && !isVideo) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['includePoster'],
        message: 'Poster upload is only supported for video mediaKind',
      });
    }

    if (data.includePoster && (!data.posterContentType || !data.posterSizeBytes)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['posterContentType'],
        message: 'posterContentType and posterSizeBytes are required when includePoster is true',
      });
    }
  });

export type PresignUploadInput = z.infer<typeof presignUploadSchema>;

export interface PresignedPosterUpload {
  posterKey: string;
  uploadUrl: string;
  publicUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export interface PresignedUploadResponse {
  photoId: string;
  mediaKind: MediaKind;
  objectKey: string;
  uploadUrl: string;
  publicUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresInSeconds: number;
  posterUpload?: PresignedPosterUpload;
}

export const confirmUploadSchema = z
  .object({
    photoId: z.string().uuid(),
    mediaKind: z.enum(MEDIA_KINDS).optional().default('polaroid'),
    objectKey: z.string().min(1).max(300),
    posterKey: z.string().min(1).max(300).optional(),
    durationMs: z.number().int().positive().max(MAX_VIDEO_DURATION_MS).optional(),
    guestName: z.string().trim().min(1).max(80).default('Wedding Guest'),
    caption: z.string().trim().max(280).optional().default(''),
    width: z.number().int().positive().max(12000).optional(),
    height: z.number().int().positive().max(12000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mediaKind !== 'video' && (data.durationMs !== undefined || data.posterKey !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mediaKind'],
        message: 'durationMs and posterKey are only valid for video mediaKind',
      });
    }
  });

export type ConfirmUploadInput = z.infer<typeof confirmUploadSchema>;

export interface WeddingPhoto {
  id: string;
  eventId: string;
  mediaKind: MediaKind;
  objectKey: string;
  url: string;
  posterUrl?: string;
  durationMs?: number;
  guestName: string;
  caption: string;
  width?: number;
  height?: number;
  likes: number;
  createdAt: string;
}

export interface PaginatedPhotosResponse {
  items: WeddingPhoto[];
  nextCursor: string | null;
  totalCount: number;
}
