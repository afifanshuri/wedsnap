import type {
  CreateEventInput,
  MediaKind,
  PaginatedPhotosResponse,
  PresignThemeAssetResponse,
  PresignedUploadResponse,
  ThemeAssetSlot,
  UpdateEventThemeInput,
  WeddingEvent,
  WeddingPhoto,
} from '@wedsnap/shared';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function listEvents(): Promise<WeddingEvent[]> {
  const res = await fetch(`${API_BASE_URL}/api/events`, { cache: 'no-store' });
  const data = await handleJson<{ items: WeddingEvent[] }>(res);
  return data.items;
}

export async function createEvent(input: CreateEventInput): Promise<WeddingEvent> {
  const res = await fetch(`${API_BASE_URL}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handleJson<WeddingEvent>(res);
}

export async function getEvent(slug: string): Promise<WeddingEvent | null> {
  const res = await fetch(`${API_BASE_URL}/api/events/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  return handleJson<WeddingEvent>(res);
}

export async function getPhotos(
  slug: string,
  cursor?: string,
  limit = 24,
  kind?: MediaKind
): Promise<PaginatedPhotosResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  if (kind) params.set('kind', kind);
  const res = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/photos?${params.toString()}`,
    { cache: 'no-store' }
  );
  return handleJson<PaginatedPhotosResponse>(res);
}

export async function likePhoto(slug: string, photoId: string): Promise<WeddingPhoto> {
  const res = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/photos/${encodeURIComponent(photoId)}/like`,
    { method: 'POST' }
  );
  return handleJson<WeddingPhoto>(res);
}

async function readImageDimensions(file: File): Promise<{ width?: number; height?: number }> {
  if (typeof window === 'undefined') return {};
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

function normalizeMimeType(rawType: string | undefined, fallback: string): string {
  const base = (rawType || fallback).split(';')[0]?.trim().toLowerCase();
  return base || fallback;
}

/**
 * High-concurrency 2-step direct-to-object-storage upload:
 * 1. Request presigned PUT URL (plus optional video poster PUT URL) from API
 * 2. Upload media bytes directly to S3/R2/MinIO (or local storage in dev)
 * 3. Confirm metadata so the keepsake appears in the live gallery
 */
export async function uploadPhotoDirect(params: {
  slug: string;
  file: File;
  guestName: string;
  caption: string;
  mediaKind?: MediaKind;
  durationMs?: number;
  posterBlob?: Blob | null;
}): Promise<WeddingPhoto> {
  const {
    slug,
    file,
    guestName,
    caption,
    mediaKind = 'polaroid',
    durationMs,
    posterBlob,
  } = params;

  const isVideo = mediaKind === 'video';
  const contentType = normalizeMimeType(
    file.type,
    isVideo ? 'video/webm' : 'image/jpeg'
  );

  const hasPoster = Boolean(isVideo && posterBlob && posterBlob.size > 0);
  const posterContentType = hasPoster
    ? normalizeMimeType(posterBlob?.type, 'image/jpeg')
    : undefined;

  const presignRes = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/photos/presign`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        mediaKind,
        contentType,
        sizeBytes: file.size,
        guestName,
        caption,
        ...(hasPoster && posterBlob && posterContentType
          ? {
              includePoster: true,
              posterContentType,
              posterSizeBytes: posterBlob.size,
            }
          : {}),
      }),
    }
  );
  const presigned = await handleJson<PresignedUploadResponse>(presignRes);

  const putRes = await fetch(presigned.uploadUrl, {
    method: presigned.method,
    headers: presigned.headers,
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`Upload to storage failed (${putRes.status})`);
  }

  let confirmedPosterKey: string | undefined;
  if (hasPoster && posterBlob && presigned.posterUpload) {
    const posterPutRes = await fetch(presigned.posterUpload.uploadUrl, {
      method: presigned.posterUpload.method,
      headers: presigned.posterUpload.headers,
      body: posterBlob,
    });
    if (posterPutRes.ok) {
      confirmedPosterKey = presigned.posterUpload.posterKey;
    }
  }

  const dims = isVideo ? {} : await readImageDimensions(file);
  const normalizedDurationMs =
    isVideo && typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0
      ? Math.round(durationMs)
      : undefined;

  const confirmRes = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/photos/confirm`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        photoId: presigned.photoId,
        mediaKind: presigned.mediaKind ?? mediaKind,
        objectKey: presigned.objectKey,
        ...(confirmedPosterKey ? { posterKey: confirmedPosterKey } : {}),
        ...(normalizedDurationMs !== undefined ? { durationMs: normalizedDurationMs } : {}),
        guestName,
        caption,
        width: dims.width,
        height: dims.height,
      }),
    }
  );
  return handleJson<WeddingPhoto>(confirmRes);
}

/**
 * Uploads a custom album cover or photobooth overlay image via presigned PUT.
 */
export async function uploadThemeAsset(
  slug: string,
  file: File,
  slot: ThemeAssetSlot
): Promise<{ objectKey: string; publicUrl: string }> {
  const contentType = normalizeMimeType(file.type, 'image/png');
  const presignRes = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/theme/presign`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slot,
        contentType,
        sizeBytes: file.size,
      }),
    }
  );
  const presigned = await handleJson<PresignThemeAssetResponse>(presignRes);

  const putRes = await fetch(presigned.uploadUrl, {
    method: presigned.method,
    headers: presigned.headers,
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`Artwork upload failed (${putRes.status})`);
  }

  return {
    objectKey: presigned.objectKey,
    publicUrl: presigned.publicUrl,
  };
}

export async function updateEventTheme(
  slug: string,
  themeConfig: UpdateEventThemeInput
): Promise<WeddingEvent> {
  const res = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/theme`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(themeConfig),
    }
  );
  return handleJson<WeddingEvent>(res);
}
