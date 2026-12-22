import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { Redis } from 'ioredis';
import {
  ALLOWED_AUDIO_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_MEDIA_MIME_TYPES,
  ALLOWED_POSTER_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
  MAX_AUDIO_SIZE_BYTES,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_POSTER_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_BYTES,
  MEDIA_KINDS,
  type MediaKind,
  type WeddingEvent,
  confirmUploadSchema,
  presignUploadSchema,
} from '@wedsnap/shared';
import { config } from '../config.js';
import { DuplicatePhotoError, InvalidCursorError, type DataStore } from '../db/store.js';
import type { RealtimeHub } from '../realtime/hub.js';
import { MIME_TO_EXT, verifyUploadedObject, type ObjectStorage } from '../storage/objectStore.js';
import { FixedWindowLimiter } from '../utils/rateLimiter.js';
import { signUploadToken, verifyUploadToken } from '../utils/uploadToken.js';

const UPLOAD_TOKEN_TTL_MS = 15 * 60 * 1000;

const VIDEO_PRESIGN_IP_LIMIT = 5;
const VIDEO_PRESIGN_EVENT_LIMIT = 60;
const AUDIO_PRESIGN_IP_LIMIT = 10;
const AUDIO_PRESIGN_EVENT_LIMIT = 60;
const RATE_LIMIT_WINDOW_SEC = 60;
const MAX_SSE_STREAMS_PER_IP = 10;
const LOCAL_OBJECT_KEY_REGEX =
  /^events\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(polaroid|photobooth|video|audio|theme)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.poster)?\.(jpg|png|webp|avif|heic|webm|mp4|m4a|mp3|ogg|wav|aac)$/i;

const MEDIA_UPLOAD_CONSTRAINTS: Record<
  MediaKind,
  { allowedMimes: readonly string[]; maxBytes: number; extPattern: string }
> = {
  polaroid: {
    allowedMimes: ALLOWED_IMAGE_MIME_TYPES,
    maxBytes: MAX_IMAGE_UPLOAD_BYTES,
    extPattern: '(jpg|png|webp|avif|heic)',
  },
  photobooth: {
    allowedMimes: ALLOWED_IMAGE_MIME_TYPES,
    maxBytes: MAX_IMAGE_UPLOAD_BYTES,
    extPattern: '(jpg|png|webp|avif|heic)',
  },
  video: {
    allowedMimes: ALLOWED_VIDEO_MIME_TYPES,
    maxBytes: MAX_VIDEO_UPLOAD_BYTES,
    extPattern: '(webm|mp4)',
  },
  audio: {
    allowedMimes: ALLOWED_AUDIO_MIME_TYPES,
    maxBytes: MAX_AUDIO_SIZE_BYTES,
    extPattern: '(webm|m4a|mp3|ogg|wav|aac)',
  },
};

function isMediaKind(value: string): value is MediaKind {
  return (MEDIA_KINDS as readonly string[]).includes(value);
}

function isValidObjectKey(
  eventId: string,
  mediaKind: MediaKind,
  photoId: string,
  objectKey: string
): boolean {
  const { extPattern } = MEDIA_UPLOAD_CONSTRAINTS[mediaKind];
  const pattern = new RegExp(`^events/${eventId}/${mediaKind}/${photoId}\\.${extPattern}$`);
  return pattern.test(objectKey);
}

function isValidPosterKey(eventId: string, photoId: string, posterKey: string): boolean {
  const pattern = new RegExp(`^events/${eventId}/video/${photoId}\\.poster\\.(jpg|webp)$`);
  return pattern.test(posterKey);
}

function resolveSseAllowedOrigin(requestOrigin: string | undefined): string | null {
  if (!requestOrigin) return null;
  if (config.corsOrigins.includes('*') || config.corsOrigins.includes(requestOrigin)) {
    return requestOrigin;
  }
  return null;
}

function checkGuestUploadGate(event: WeddingEvent): { error: string; code: string } | null {
  if (event.paymentStatus === 'draft') {
    return {
      error: 'This wedding album is not unlocked for uploads yet.',
      code: 'EVENT_UNPAID',
    };
  }
  if (event.uploadsLocked === true) {
    return {
      error: 'Uploads are currently closed by the couple.',
      code: 'UPLOADS_LOCKED',
    };
  }
  return null;
}

export async function registerPhotoRoutes(
  app: FastifyInstance,
  store: DataStore,
  storage: ObjectStorage,
  hub: RealtimeHub,
  redis: Redis | null,
  requireHostAuth: preHandlerHookHandler
): Promise<void> {
  const videoLimiter = new FixedWindowLimiter(redis);
  const activeSseClients = new Set<() => void>();
  const sseStreamsByIp = new Map<string, number>();

  // Drain open SSE responses before Fastify's server.close() waits on keep-alive sockets
  app.addHook('preClose', async () => {
    for (const closeClient of [...activeSseClients]) {
      closeClient();
    }
  });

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
        let objectKey: string;
        try {
          objectKey = decodeURIComponent(request.params.objectKey);
        } catch {
          return reply.status(400).send({ error: 'Invalid object key encoding' });
        }

        if (!LOCAL_OBJECT_KEY_REGEX.test(objectKey)) {
          return reply.status(400).send({ error: 'Invalid object key format' });
        }

        const rawContentType = request.headers['content-type'];
        const normalizedMime =
          typeof rawContentType === 'string'
            ? (rawContentType.split(';')[0]?.trim().toLowerCase() ?? '')
            : '';
        const expectedExt = MIME_TO_EXT[normalizedMime];
        if (!expectedExt || !objectKey.toLowerCase().endsWith(expectedExt)) {
          return reply.status(400).send({ error: 'Content-Type does not match object key extension' });
        }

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
          keyGenerator: (request) =>
            `${request.ip}:${(request.params as { slug?: string }).slug ?? ''}`,
        },
      },
    },
    async (request, reply) => {
      const event = await store.getEventBySlug(request.params.slug);
      if (!event) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      const gateError = checkGuestUploadGate(event);
      if (gateError) {
        return reply.status(403).send(gateError);
      }

      const parsed = presignUploadSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid upload request',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      if (parsed.data.mediaKind === 'video' || parsed.data.mediaKind === 'audio') {
        const isVideo = parsed.data.mediaKind === 'video';
        const ipMax = isVideo ? VIDEO_PRESIGN_IP_LIMIT : AUDIO_PRESIGN_IP_LIMIT;
        const eventMax = isVideo ? VIDEO_PRESIGN_EVENT_LIMIT : AUDIO_PRESIGN_EVENT_LIMIT;
        const kindLabel = parsed.data.mediaKind;

        const ipLimit = await videoLimiter.consume(
          `rl:${kindLabel}:ip:${request.ip}`,
          ipMax,
          RATE_LIMIT_WINDOW_SEC
        );
        if (!ipLimit.allowed) {
          reply.header('Retry-After', String(ipLimit.retryAfterSec));
          return reply.status(429).send({ error: `Too many ${kindLabel} upload requests. Please wait a moment.` });
        }

        const eventLimit = await videoLimiter.consume(
          `rl:${kindLabel}:event:${event.id}`,
          eventMax,
          RATE_LIMIT_WINDOW_SEC
        );
        if (!eventLimit.allowed) {
          reply.header('Retry-After', String(eventLimit.retryAfterSec));
          return reply.status(429).send({ error: `Event ${kindLabel} upload queue is busy. Please try again shortly.` });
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

      const uploadToken = signUploadToken(
        {
          eventId: event.id,
          objectKey: presigned.objectKey,
          posterObjectKey: presigned.posterUpload?.posterKey ?? null,
          mediaType: presigned.mediaKind,
          exp: Date.now() + UPLOAD_TOKEN_TTL_MS,
        },
        config.uploadTokenSecret
      );

      return reply.status(200).send({
        ...presigned,
        uploadToken,
      });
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

      const gateError = checkGuestUploadGate(event);
      if (gateError) {
        return reply.status(403).send(gateError);
      }

      const parsed = confirmUploadSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid photo confirmation payload',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const {
        photoId,
        mediaKind,
        objectKey,
        posterKey,
        durationMs,
        guestName,
        caption,
        wishColor,
        width,
        height,
        uploadToken,
      } = parsed.data;

      if (!uploadToken) {
        return reply.status(400).send({ error: 'uploadToken is required' });
      }

      const tokenValid = verifyUploadToken(
        uploadToken,
        {
          eventId: event.id,
          objectKey,
          posterObjectKey: posterKey ?? null,
          mediaType: mediaKind,
        },
        config.uploadTokenSecret
      );
      if (!tokenValid) {
        return reply.status(403).send({ error: 'Invalid or expired uploadToken' });
      }

      if (!isValidObjectKey(event.id, mediaKind, photoId, objectKey)) {
        return reply.status(400).send({ error: 'Object key does not match event or media kind' });
      }

      if (posterKey && !isValidPosterKey(event.id, photoId, posterKey)) {
        return reply.status(400).send({ error: 'Poster key does not match event or video ID' });
      }

      const { allowedMimes, maxBytes } = MEDIA_UPLOAD_CONSTRAINTS[mediaKind];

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
          wishColor: wishColor ?? null,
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

  // Host moderation: delete a guest photo/video scoped strictly to the host's event
  app.delete<{ Params: { slug: string; photoId: string } }>(
    '/api/events/:slug/photos/:photoId',
    { preHandler: [requireHostAuth] },
    async (request, reply) => {
      const event = request.hostEvent!;
      const deleted = await store.deletePhoto(event.id, request.params.photoId);
      if (!deleted) {
        return reply.status(404).send({ error: 'Photo not found' });
      }

      const eventPrefix = `events/${event.id}/`;
      const keysToRemove = [deleted.photo.objectKey, deleted.posterKey].filter(
        (key): key is string =>
          Boolean(key) && !key!.startsWith('demo/') && key!.startsWith(eventPrefix)
      );

      for (const key of keysToRemove) {
        try {
          await storage.deleteObject(key);
        } catch (err) {
          request.log.warn({ err, key, eventId: event.id }, 'Best-effort storage delete failed');
        }
      }

      await hub.publish(event.id, {
        type: 'photo.deleted',
        photoId: deleted.photo.id,
      });

      return reply.status(200).send({ deleted: true, photoId: deleted.photo.id });
    }
  );

  // Real-time Server-Sent Events (SSE) stream for live wedding wall & guest feeds
  app.get<{ Params: { slug: string } }>(
    '/api/events/:slug/stream',
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const clientIp = request.ip;
      const activeForIp = sseStreamsByIp.get(clientIp) ?? 0;
      if (activeForIp >= MAX_SSE_STREAMS_PER_IP) {
        return reply.status(429).send({ error: 'Too many active live stream connections' });
      }

      const event = await store.getEventBySlug(request.params.slug);
      if (!event) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      sseStreamsByIp.set(clientIp, activeForIp + 1);

      const allowedOrigin = resolveSseAllowedOrigin(request.headers.origin);
      const sseHeaders: Record<string, string> = {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        Vary: 'Origin',
      };
      if (allowedOrigin) {
        sseHeaders['Access-Control-Allow-Origin'] = allowedOrigin;
      }

      reply.raw.writeHead(200, sseHeaders);

      reply.raw.write(`event: connected\ndata: ${JSON.stringify({ eventId: event.id })}\n\n`);

      const unsubscribe = hub.subscribe(event.id, (payload) => {
        if (!reply.raw.writableEnded && !reply.raw.destroyed) {
          reply.raw.write(`event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`);
        }
      });

      const heartbeat = setInterval(() => {
        if (!reply.raw.writableEnded && !reply.raw.destroyed) {
          reply.raw.write(': keepalive\n\n');
        }
      }, 25_000);
      heartbeat.unref?.();

      let closed = false;
      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        activeSseClients.delete(cleanup);
        const remaining = (sseStreamsByIp.get(clientIp) ?? 1) - 1;
        if (remaining <= 0) {
          sseStreamsByIp.delete(clientIp);
        } else {
          sseStreamsByIp.set(clientIp, remaining);
        }
        if (!reply.raw.writableEnded && !reply.raw.destroyed) {
          reply.raw.end();
        }
      };

      activeSseClients.add(cleanup);
      request.raw.on('close', cleanup);
      reply.raw.on('error', cleanup);

      return reply;
    }
  );
}
