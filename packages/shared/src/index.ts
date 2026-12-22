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

export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export const ALBUM_TEXTURES = ['linen', 'smooth', 'paper'] as const;
export type AlbumTexture = (typeof ALBUM_TEXTURES)[number];

export const ALBUM_FONT_STYLES = [
  'editorial',
  'classic',
  'modern',
  'romantic',
  'minimal',
  'artdeco',
] as const;
export type AlbumFontStyle = (typeof ALBUM_FONT_STYLES)[number];

export const ALBUM_FRAME_STYLES = [
  'classic-double',
  'botanical-arch',
  'minimal-line',
  'ornate-corner',
  'velvet-inset',
  'none',
] as const;
export type AlbumFrameStyle = (typeof ALBUM_FRAME_STYLES)[number];

export const TEXT_ALIGNMENTS = ['left', 'center', 'right'] as const;
export type ThemeTextAlign = (typeof TEXT_ALIGNMENTS)[number];

export const PHOTOBOOTH_FRAME_CORNERS = ['rounded', 'sharp'] as const;
export type PhotoboothFrameCorners = (typeof PHOTOBOOTH_FRAME_CORNERS)[number];

export const PHOTOBOOTH_FRAME_STYLES = [
  'classic',
  'film-perforated',
  'polaroid-thin',
  'double-line',
  'gold-foil',
] as const;
export type PhotoboothFrameStyle = (typeof PHOTOBOOTH_FRAME_STYLES)[number];

export const PHOTOBOOTH_PATTERNS = [
  'solid',
  'checkered',
  'dots',
  'linen',
  'confetti',
] as const;
export type PhotoboothPattern = (typeof PHOTOBOOTH_PATTERNS)[number];

export const THEME_ASSET_SLOTS = ['cover', 'overlay'] as const;
export type ThemeAssetSlot = (typeof THEME_ASSET_SLOTS)[number];

// Explicitly excludes image/svg+xml to prevent stored XSS
export const ALLOWED_THEME_ASSET_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const MAX_THEME_ASSET_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALBUM_COVER_COLOR_PRESETS = [
  '#F5EFE6', // Warm Linen
  '#E8DFD5', // Champagne
  '#2C3E35', // Forest Velvet
  '#5C3A41', // Vintage Burgundy
  '#1F2937', // Midnight Slate
  '#D9C5B2', // Sand
] as const;

const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, 'Must be a valid 6-digit hex color (e.g. #F5EFE6)');

// Reject ASCII control characters (0x00-0x1F, 0x7F)
const safePlainText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .refine((v) => !/[\x00-\x1F\x7F]/.test(v), 'Control characters are not allowed');

const themeObjectKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .nullable()
  .optional();

export const albumThemeInputSchema = z.object({
  coverColor: hexColorSchema.optional(),
  spineColor: hexColorSchema.optional(),
  texture: z.enum(ALBUM_TEXTURES).optional(),
  fontStyle: z.enum(ALBUM_FONT_STYLES).optional(),
  coverImageKey: themeObjectKeySchema,
  subtitle: safePlainText(80).optional(),
  frameStyle: z.enum(ALBUM_FRAME_STYLES).optional(),
  textColor: hexColorSchema.nullable().optional(),
  titleScale: z.number().min(0.75).max(1.4).optional(),
  subtitleScale: z.number().min(0.75).max(1.4).optional(),
  textAlign: z.enum(TEXT_ALIGNMENTS).optional(),
  textOffsetY: z.number().int().min(-36).max(36).optional(),
  showDate: z.boolean().optional(),
  showLocation: z.boolean().optional(),
});

export const photoboothThemeInputSchema = z.object({
  stripBgColor: hexColorSchema.optional(),
  textColor: hexColorSchema.optional(),
  frameCorners: z.enum(PHOTOBOOTH_FRAME_CORNERS).optional(),
  footerText: safePlainText(60).optional(),
  showDate: z.boolean().optional(),
  overlayImageKey: themeObjectKeySchema,
  frameStyle: z.enum(PHOTOBOOTH_FRAME_STYLES).optional(),
  pattern: z.enum(PHOTOBOOTH_PATTERNS).optional(),
  fontStyle: z.enum(ALBUM_FONT_STYLES).optional(),
  footerTextSize: z.number().min(0.75).max(1.5).optional(),
  textAlign: z.enum(TEXT_ALIGNMENTS).optional(),
  textOffsetY: z.number().int().min(-20).max(20).optional(),
  showCoupleNames: z.boolean().optional(),
  headerText: safePlainText(40).optional(),
});

export const updateEventThemeSchema = z
  .object({
    album: albumThemeInputSchema.optional(),
    photobooth: photoboothThemeInputSchema.optional(),
  })
  .refine((data) => data.album !== undefined || data.photobooth !== undefined, {
    message: 'At least one of album or photobooth must be provided',
  });

export type UpdateEventThemeInput = z.infer<typeof updateEventThemeSchema>;

export interface AlbumThemeConfig {
  coverColor: string;
  spineColor: string;
  texture: AlbumTexture;
  fontStyle: AlbumFontStyle;
  coverImageKey?: string | null;
  coverImageUrl?: string | null;
  subtitle?: string;
  frameStyle: AlbumFrameStyle;
  textColor: string | null;
  titleScale: number;
  subtitleScale: number;
  textAlign: ThemeTextAlign;
  textOffsetY: number;
  showDate: boolean;
  showLocation: boolean;
}

export interface PhotoboothThemeConfig {
  stripBgColor: string;
  textColor: string;
  frameCorners: PhotoboothFrameCorners;
  footerText?: string;
  showDate: boolean;
  overlayImageKey?: string | null;
  overlayImageUrl?: string | null;
  frameStyle: PhotoboothFrameStyle;
  pattern: PhotoboothPattern;
  fontStyle: AlbumFontStyle;
  footerTextSize: number;
  textAlign: ThemeTextAlign;
  textOffsetY: number;
  showCoupleNames: boolean;
  headerText?: string;
}

export interface EventThemeConfig {
  album?: Partial<AlbumThemeConfig>;
  photobooth?: Partial<PhotoboothThemeConfig>;
}

export interface ResolvedEventThemeConfig {
  album: AlbumThemeConfig;
  photobooth: PhotoboothThemeConfig;
}

export const DEFAULT_EVENT_THEME_CONFIG: ResolvedEventThemeConfig = {
  album: {
    coverColor: '#F5EFE6',
    spineColor: '#D6C7B2',
    texture: 'linen',
    fontStyle: 'editorial',
    coverImageKey: null,
    coverImageUrl: null,
    subtitle: '',
    frameStyle: 'classic-double',
    textColor: null,
    titleScale: 1,
    subtitleScale: 1,
    textAlign: 'center',
    textOffsetY: 0,
    showDate: true,
    showLocation: true,
  },
  photobooth: {
    stripBgColor: '#FFFFFF',
    textColor: '#1F2937',
    frameCorners: 'rounded',
    footerText: '',
    showDate: true,
    overlayImageKey: null,
    overlayImageUrl: null,
    frameStyle: 'classic',
    pattern: 'solid',
    fontStyle: 'editorial',
    footerTextSize: 1,
    textAlign: 'center',
    textOffsetY: 0,
    showCoupleNames: true,
    headerText: '',
  },
};

export const DEFAULT_EVENT_THEME = DEFAULT_EVENT_THEME_CONFIG;

export function resolveEventTheme(raw?: EventThemeConfig | null): ResolvedEventThemeConfig {
  const album = raw?.album;
  const photobooth = raw?.photobooth;

  return {
    album: {
      coverColor: album?.coverColor ?? DEFAULT_EVENT_THEME_CONFIG.album.coverColor,
      spineColor: album?.spineColor ?? DEFAULT_EVENT_THEME_CONFIG.album.spineColor,
      texture: album?.texture ?? DEFAULT_EVENT_THEME_CONFIG.album.texture,
      fontStyle: album?.fontStyle ?? DEFAULT_EVENT_THEME_CONFIG.album.fontStyle,
      coverImageKey: album?.coverImageKey ?? DEFAULT_EVENT_THEME_CONFIG.album.coverImageKey,
      coverImageUrl: album?.coverImageUrl ?? DEFAULT_EVENT_THEME_CONFIG.album.coverImageUrl,
      subtitle: album?.subtitle ?? DEFAULT_EVENT_THEME_CONFIG.album.subtitle,
      frameStyle: album?.frameStyle ?? DEFAULT_EVENT_THEME_CONFIG.album.frameStyle,
      textColor: album?.textColor ?? DEFAULT_EVENT_THEME_CONFIG.album.textColor,
      titleScale: album?.titleScale ?? DEFAULT_EVENT_THEME_CONFIG.album.titleScale,
      subtitleScale: album?.subtitleScale ?? DEFAULT_EVENT_THEME_CONFIG.album.subtitleScale,
      textAlign: album?.textAlign ?? DEFAULT_EVENT_THEME_CONFIG.album.textAlign,
      textOffsetY: album?.textOffsetY ?? DEFAULT_EVENT_THEME_CONFIG.album.textOffsetY,
      showDate: album?.showDate ?? DEFAULT_EVENT_THEME_CONFIG.album.showDate,
      showLocation: album?.showLocation ?? DEFAULT_EVENT_THEME_CONFIG.album.showLocation,
    },
    photobooth: {
      stripBgColor: photobooth?.stripBgColor ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.stripBgColor,
      textColor: photobooth?.textColor ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.textColor,
      frameCorners: photobooth?.frameCorners ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.frameCorners,
      footerText: photobooth?.footerText ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.footerText,
      showDate: photobooth?.showDate ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.showDate,
      overlayImageKey:
        photobooth?.overlayImageKey ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.overlayImageKey,
      overlayImageUrl:
        photobooth?.overlayImageUrl ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.overlayImageUrl,
      frameStyle: photobooth?.frameStyle ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.frameStyle,
      pattern: photobooth?.pattern ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.pattern,
      fontStyle: photobooth?.fontStyle ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.fontStyle,
      footerTextSize:
        photobooth?.footerTextSize ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.footerTextSize,
      textAlign: photobooth?.textAlign ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.textAlign,
      textOffsetY: photobooth?.textOffsetY ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.textOffsetY,
      showCoupleNames:
        photobooth?.showCoupleNames ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.showCoupleNames,
      headerText: photobooth?.headerText ?? DEFAULT_EVENT_THEME_CONFIG.photobooth.headerText,
    },
  };
}

export const presignThemeAssetSchema = z.object({
  slot: z.enum(THEME_ASSET_SLOTS),
  contentType: z.enum(ALLOWED_THEME_ASSET_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_THEME_ASSET_BYTES),
});

export type PresignThemeAssetInput = z.infer<typeof presignThemeAssetSchema>;

export interface PresignedThemeAssetResponse {
  assetId: string;
  slot: ThemeAssetSlot;
  objectKey: string;
  uploadUrl: string;
  publicUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export type PresignThemeAssetResponse = PresignedThemeAssetResponse;

export const PAYMENT_STATUSES = ['draft', 'paid'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const USER_ROLES = ['couple', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface HostUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  provider: 'supabase' | 'local-dev';
}

export type AuthUser = HostUser;

export const authRegisterSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(160)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(2).max(80),
});

export type AuthRegisterInput = z.infer<typeof authRegisterSchema>;

export const authLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(160)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});

export type AuthLoginInput = z.infer<typeof authLoginSchema>;

export interface AuthSessionResponse {
  user: HostUser;
  accessToken: string;
}

export interface ChipCheckoutResponse {
  purchaseId: string;
  checkoutUrl: string | null;
  simulated: boolean;
  paymentStatus: PaymentStatus;
}

export const updateEventSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    coupleNames: z.string().trim().min(2).max(120).optional(),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format').optional(),
    location: z.string().trim().max(160).optional(),
    welcomeMessage: z.string().trim().max(500).optional(),
    uploadsLocked: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateEventInput = z.infer<typeof updateEventSchema>;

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
  themeConfig?: EventThemeConfig;
  hostUserId?: string | null;
  paymentStatus?: PaymentStatus;
  uploadsLocked?: boolean;
  chipPurchaseId?: string | null;
  paidAt?: string | null;
}

export const MEDIA_KINDS = ['polaroid', 'photobooth', 'video', 'audio'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export interface HostEventSummary extends WeddingEvent {
  polaroidCount: number;
  photoboothCount: number;
  videoCount: number;
  audioCount: number;
  countsByKind: Record<MediaKind, number>;
  totalLikes: number;
}

export const adminUpdateEventSchema = z
  .object({
    paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
    uploadsLocked: z.boolean().optional(),
  })
  .strict()
  .refine((d) => d.paymentStatus !== undefined || d.uploadsLocked !== undefined, {
    message: 'At least one field (paymentStatus or uploadsLocked) must be provided',
  });

export type AdminUpdateEventInput = z.infer<typeof adminUpdateEventSchema>;

export interface AdminOverviewMetrics {
  totalCouples: number;
  totalEvents: number;
  paidEvents: number;
  draftEvents: number;
  chipPaidEvents: number;
  totalMedia: number;
  polaroidCount: number;
  photoboothCount: number;
  videoCount: number;
  audioCount: number;
  totalLikes: number;
  unitPriceSen: number;
  estimatedRevenueSen: number;
  estimatedRevenueMyr: number;
}

export interface AdminOverviewHealth {
  db: 'ok' | 'down';
  redis: 'ok' | 'down' | 'disabled';
  storage: 'ok' | 'down' | 'local';
  dbDriver: 'memory' | 'postgres';
  storageDriver: 'local' | 's3';
  authMode: 'supabase' | 'local-dev' | 'unconfigured';
  uptimeSec: number;
  timestamp: string;
}

export interface AdminOverviewResponse {
  metrics: AdminOverviewMetrics;
  health: AdminOverviewHealth;
}

export interface AdminEventSummary extends HostEventSummary {
  hostEmail: string | null;
  hostName: string | null;
}

export type AdminEventItem = AdminEventSummary;

export interface AdminEventsResponse {
  items: AdminEventSummary[];
  total: number;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  eventCount: number;
  paidEventCount: number;
  totalMediaCount: number;
  createdAt: string;
  lastSeenAt: string;
}

export type AdminUserItem = AdminUserSummary;

export interface AdminUsersResponse {
  items: AdminUserSummary[];
  total: number;
}

export interface AdminDeleteEventResponse {
  deleted: true;
  slug: string;
  deletedMediaCount: number;
  storageCleanupErrors: number;
}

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

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
] as const;

export const ALLOWED_POSTER_MIME_TYPES = [
  'image/jpeg',
  'image/webp',
] as const;

export const ALLOWED_MEDIA_MIME_TYPES = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  ...ALLOWED_VIDEO_MIME_TYPES,
  ...ALLOWED_AUDIO_MIME_TYPES,
] as const;

export const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB (polaroid & photobooth)
export const MAX_VIDEO_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB (hard cap for VHS clips)
export const MAX_AUDIO_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB (Vinyl voice wishes)
export const MAX_POSTER_UPLOAD_BYTES = 1 * 1024 * 1024; // 1 MB (video thumbnail frame)
export const DEFAULT_VIDEO_DURATION_MS = 15_000; // 15s UX default
export const MAX_VIDEO_DURATION_MS = 30_000; // 30s hard server cap
export const MAX_AUDIO_DURATION_MS = 60_000; // 60s hard server cap for voice wishes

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
    wishColor: z.string().regex(HEX_COLOR_REGEX).nullable().optional(),
    includePoster: z.boolean().optional().default(false),
    posterContentType: z.enum(ALLOWED_POSTER_MIME_TYPES).optional(),
    posterSizeBytes: z.number().int().positive().max(MAX_POSTER_UPLOAD_BYTES).optional(),
  })
  .superRefine((data, ctx) => {
    const isVideo = data.mediaKind === 'video';
    const isAudio = data.mediaKind === 'audio';
    const allowedMimes: readonly string[] = isVideo
      ? ALLOWED_VIDEO_MIME_TYPES
      : isAudio
        ? ALLOWED_AUDIO_MIME_TYPES
        : ALLOWED_IMAGE_MIME_TYPES;

    if (!allowedMimes.includes(data.contentType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contentType'],
        message: `Content type ${data.contentType} is not allowed for mediaKind "${data.mediaKind}"`,
      });
    }

    const maxBytes = isVideo
      ? MAX_VIDEO_UPLOAD_BYTES
      : isAudio
        ? MAX_AUDIO_SIZE_BYTES
        : MAX_IMAGE_UPLOAD_BYTES;
    if (data.sizeBytes > maxBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sizeBytes'],
        message: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit for ${data.mediaKind}`,
      });
    }

    if (!isVideo && (data.includePoster || data.posterContentType !== undefined || data.posterSizeBytes !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [data.includePoster ? 'includePoster' : 'posterContentType'],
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
  uploadToken?: string;
}

export const confirmUploadSchema = z
  .object({
    photoId: z.string().uuid(),
    mediaKind: z.enum(MEDIA_KINDS).optional().default('polaroid'),
    objectKey: z.string().min(1).max(300),
    posterKey: z.string().min(1).max(300).optional(),
    durationMs: z
      .number()
      .int()
      .positive()
      .max(Math.max(MAX_VIDEO_DURATION_MS, MAX_AUDIO_DURATION_MS))
      .optional(),
    guestName: z.string().trim().min(1).max(80).default('Wedding Guest'),
    caption: z.string().trim().max(280).optional().default(''),
    wishColor: z.string().regex(HEX_COLOR_REGEX).nullable().optional(),
    width: z.number().int().positive().max(12000).optional(),
    height: z.number().int().positive().max(12000).optional(),
    uploadToken: z.string().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mediaKind !== 'video' && data.posterKey !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['posterKey'],
        message: 'posterKey is only valid for video mediaKind',
      });
    }

    const isTimedMedia = data.mediaKind === 'video' || data.mediaKind === 'audio';
    if (!isTimedMedia && data.durationMs !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['durationMs'],
        message: 'durationMs is only valid for video and audio mediaKind',
      });
    }

    if (data.mediaKind === 'video') {
      if (typeof data.durationMs !== 'number' || data.durationMs <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['durationMs'],
          message: 'durationMs is required for video uploads',
        });
      } else if (data.durationMs > MAX_VIDEO_DURATION_MS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['durationMs'],
          message: `durationMs must not exceed ${MAX_VIDEO_DURATION_MS}ms for video uploads`,
        });
      }
    }

    if (data.mediaKind === 'audio') {
      if (typeof data.durationMs !== 'number' || data.durationMs <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['durationMs'],
          message: 'durationMs is required for audio uploads',
        });
      } else if (data.durationMs > MAX_AUDIO_DURATION_MS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['durationMs'],
          message: `durationMs must not exceed ${MAX_AUDIO_DURATION_MS}ms for audio uploads`,
        });
      }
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
  wishColor?: string | null;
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
