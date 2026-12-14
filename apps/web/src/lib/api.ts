import type {
  CreateEventInput,
  PaginatedPhotosResponse,
  PresignedUploadResponse,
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
  limit = 24
): Promise<PaginatedPhotosResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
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

/**
 * High-concurrency 2-step direct-to-object-storage upload:
 * 1. Request presigned PUT URL from API
 * 2. Upload image bytes directly to S3/R2/MinIO (or local storage in dev)
 * 3. Confirm metadata so the photo appears in the live gallery
 */
export async function uploadPhotoDirect(params: {
  slug: string;
  file: File;
  guestName: string;
  caption: string;
}): Promise<WeddingPhoto> {
  const { slug, file, guestName, caption } = params;
  const contentType = file.type || 'image/jpeg';

  const presignRes = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/photos/presign`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        contentType,
        sizeBytes: file.size,
        guestName,
        caption,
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

  const dims = await readImageDimensions(file);

  const confirmRes = await fetch(
    `${API_BASE_URL}/api/events/${encodeURIComponent(slug)}/photos/confirm`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        photoId: presigned.photoId,
        objectKey: presigned.objectKey,
        guestName,
        caption,
        width: dims.width,
        height: dims.height,
      }),
    }
  );
  return handleJson<WeddingPhoto>(confirmRes);
}
