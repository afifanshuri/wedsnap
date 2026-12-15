import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_MEDIA_MIME_TYPES,
  ALLOWED_POSTER_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_POSTER_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_BYTES,
  MEDIA_KINDS,
  type MediaKind,
  confirmUploadSchema,
  presignUploadSchema,
} from '@wedsnap/shared';
import { config } from '../config.js';
import { DuplicatePhotoError, InvalidCursorError, type DataStore } from '../db/store.js';
import type { RealtimeHub } from '../realtime/hub.js';
import { verifyUploadedObject, type ObjectStorage } from '../storage/objectStore.js';
import { FixedWindowLimiter } from '../utils/rateLimiter.js';

const VIDEO_PRESIGN_IP_LIMIT = 5;
const VIDEO_PRESIGN_EVENT_LIMIT = 60;
const RATE_LIMIT_WINDOW_SEC = 60;

function isMediaKind(value: string): value is MediaKind {
  return (MEDIA_KINDS as readonly string[]).includes(value);
}

function isValidObjectKey(
  eventId: string,
  mediaKind: MediaKind,
  photoId: string,
  objectKey: string
): boolean {
  const extPattern = mediaKind === 'video' ? '(webm|mp4)' : '(jpg|png|webp|avif|heic)';
  const pattern = new RegExp(`^events/${eventId}/${mediaKind}/${photoId}\\.${extPattern}$`);
  return pattern.test(objectKey);
}

function isValidPosterKey(eventId: string, photoId: string, posterKey: string): boolean {
  const pattern = new RegExp(`^events/${eventId}/video/${photoId}\\.poster\\.(jpg|webp)$`);
  return pattern.test(posterKey);
}

export async function registerPhotoRoutes(
  app: FastifyInstance,
  store: DataStore,
  storage: ObjectStorage,
  hub: RealtimeHub,
  redis: Redis | null = null
): Promise<void> {
  const videoLimiter = new FixedWindowLimiter(redis);

  // Accept raw image and video binaries for local direct-PUT dev uploads
  if (config.storageDriver === 'local') {
    for (const mime of ALLOWED_MEDIA_MIME_TYPES) {
      app.addContentTypeParser(
        mime,
        { parseAs: 'buffer', bodyLimit: MAX_VIDEO_UPLOAD_BYTES },
        (_req, body, done) => {
          done(null, body);
        }
      );
    }

    app.put<{ Params: { objectKey: string } }>(
      '/api/uploads/local/:objectKey',
      async (request, reply) => {
        const objectKey = decodeURIComponent(request.params.objectKey);
        const body = request.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          return reply.status(400).send({ error: 'Empty media payload' });
        }
        if (!storage.saveLocalObject) {
          return reply.status(500).send({ error: 'Local storage is not enabled' });
        }

        await storage.saveLocalObject(objectKey, body);
        return reply.status(200).send({ ok: true, objectKey });
      }
    );
  }

  // Cursor-paginated media feed (O(1) keyset pagination with optional ?kind= filter)
  app.get<{
    Params: { slug: string };
    Querystring: { limit?: string; cursor?: string; kind?: string };
  }>('/api/events/:slug/photos', async (request, reply) => {
    const event = await store.getEventBySlug(request.params.slug);
    if (!event) {
      return reply.status(404).send({ error: 'Wedding event not found' });
    }

    let kind: MediaKind | undefined;
    if (request.query.kind !== undefined && request.query.kind !== '') {
      if (!isMediaKind(request.query.kind)) {
        return reply.status(400).send({
          error: `Invalid media kind. Expected one of: ${MEDIA_KINDS.join(', ')}`,
        });
      }
      kind = request.query.kind;
    }

    const rawLimit = Number(request.query.limit ?? 24);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, rawLimit), 60) : 24;

    try {
      const page = await store.listPhotos(event.id, limit, request.query.cursor, kind);
      reply.header('Cache-Control', 'public, max-age=2, stale-while-revalidate=10');
      return page;
    } catch (err) {
      if (err instanceof InvalidCursorError) {
        return reply.status(400).send({ error: err.message });
      }
      throw err;
    }
  });

  // Step 1 of direct-to-storage upload: request a presigned PUT URL
  app.post<{ Params: { slug: string } }>(
    '/api/events/:slug/photos/presign',
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const event = await store.getEventBySlug(request.params.slug);
      if (!event) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      const parsed = presignUploadSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid upload request',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      if (parsed.data.mediaKind === 'video') {
        const ipLimit = await videoLimiter.consume(
          `rl:video:ip:${request.ip}`,
          VIDEO_PRESIGN_IP_LIMIT,
          RATE_LIMIT_WINDOW_SEC
        );
        if (!ipLimit.allowed) {
          reply.header('Retry-After', String(ipLimit.retryAfterSec));
          return reply.status(429).send({ error: 'Too many video upload requests. Please wait a moment.' });
        }

        const eventLimit = await videoLimiter.consume(
          `rl:video:event:${event.id}`,
          VIDEO_PRESIGN_EVENT_LIMIT,
          RATE_LIMIT_WINDOW_SEC
        );
        if (!eventLimit.allowed) {
          reply.header('Retry-After', String(eventLimit.retryAfterSec));
          return reply.status(429).send({ error: 'Event video upload queue is busy. Please try again shortly.' });
        }
      }

      const presigned = await storage.createPresignedUpload({
        eventId: event.id,
        mediaKind: parsed.data.mediaKind,
        contentType: parsed.data.contentType,
        sizeBytes: parsed.data.sizeBytes,
        includePoster: parsed.data.includePoster,
        posterContentType: parsed.data.posterContentType,
        posterSizeBytes: parsed.data.posterSizeBytes,
      });

      return reply.status(200).send(presigned);
    }
  );

  // Step 2: verify uploaded object(s) in storage and persist metadata
  app.post<{ Params: { slug: string } }>(
    '/api/events/:slug/photos/confirm',
    {
      config: {
        rateLimit: {
          max: 25,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const event = await store.getEventBySlug(request.params.slug);
      if (!event) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      const parsed = confirmUploadSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid photo confirmation payload',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const { photoId, mediaKind, objectKey, posterKey, durationMs, guestName, caption, width, height } =
        parsed.data;

      if (!isValidObjectKey(event.id, mediaKind, photoId, objectKey)) {
        return reply.status(400).send({ error: 'Object key does not match event or media kind' });
      }

      if (posterKey && !isValidPosterKey(event.id, photoId, posterKey)) {
        return reply.status(400).send({ error: 'Poster key does not match event or video ID' });
      }

      const allowedMimes =
        mediaKind === 'video' ? ALLOWED_VIDEO_MIME_TYPES : ALLOWED_IMAGE_MIME_TYPES;
      const maxBytes = mediaKind === 'video' ? MAX_VIDEO_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;

      const mediaError = await verifyUploadedObject(storage, objectKey, allowedMimes, maxBytes, 'media');
      if (mediaError) {
        return reply.status(400).send({ error: mediaError });
      }

      if (posterKey) {
        const posterError = await verifyUploadedObject(
          storage,
          posterKey,
          ALLOWED_POSTER_MIME_TYPES,
          MAX_POSTER_UPLOAD_BYTES,
          'poster'
        );
        if (posterError) {
          return reply.status(400).send({ error: posterError });
        }
      }

      try {
        const photo = await store.addPhoto({
          id: photoId,
          eventId: event.id,
          mediaKind,
          objectKey,
          url: storage.getPublicUrl(objectKey),
          posterKey,
          posterUrl: posterKey ? storage.getPublicUrl(posterKey) : undefined,
          durationMs,
          guestName,
          caption,
          width,
          height,
        });

        await hub.publish(event.id, { type: 'photo.created', photo });
        return reply.status(201).send(photo);
      } catch (err) {
        if (err instanceof DuplicatePhotoError) {
          return reply.status(409).send({ error: err.message });
        }
        throw err;
      }
    }
  );

  // Like / heart a photo
  app.post<{ Params: { slug: string; photoId: string } }>(
    '/api/events/:slug/photos/:photoId/like',
    async (request, reply) => {
      const event = await store.getEventBySlug(request.params.slug);
      if (!event) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      const updated = await store.likePhoto(event.id, request.params.photoId);
      if (!updated) {
        return reply.status(404).send({ error: 'Photo not found' });
      }

      await hub.publish(event.id, {
        type: 'photo.liked',
        photoId: updated.id,
        likes: updated.likes,
      });

      return updated;
    }
  );

  // Real-time Server-Sent Events (SSE) stream for live wedding wall & guest feeds
  app.get<{ Params: { slug: string } }>('/api/events/:slug/stream', async (request, reply) => {
    const event = await store.getEventBySlug(request.params.slug);
    if (!event) {
      return reply.status(404).send({ error: 'Wedding event not found' });
    }

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': config.corsOrigin,
    });

    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ eventId: event.id })}\n\n`);

    const unsubscribe = hub.subscribe(event.id, (payload) => {
      reply.raw.write(`event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      reply.raw.write(': keepalive\n\n');
    }, 25_000);

    request.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });

    return reply;
  });
}
