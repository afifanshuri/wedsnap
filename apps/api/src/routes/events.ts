import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { Redis } from 'ioredis';
import {
  ALLOWED_THEME_ASSET_MIME_TYPES,
  MAX_THEME_ASSET_BYTES,
  createEventSchema,
  presignThemeAssetSchema,
  updateEventThemeSchema,
  type AlbumThemeConfig,
  type EventThemeConfig,
  type PhotoboothThemeConfig,
} from '@wedsnap/shared';
import type { DataStore } from '../db/store.js';
import type { RealtimeHub } from '../realtime/hub.js';
import { verifyUploadedObject, type ObjectStorage } from '../storage/objectStore.js';
import { FixedWindowLimiter } from '../utils/rateLimiter.js';

const THEME_PRESIGN_IP_LIMIT = 20;
const THEME_PRESIGN_EVENT_LIMIT = 60;
const RATE_LIMIT_WINDOW_SEC = 60;

export interface EventRouteOptions {
  requireHostAuth?: preHandlerHookHandler;
}

// Plug-in seam for BE-5 host authentication guard
const defaultRequireHostAuth: preHandlerHookHandler = async () => {};

function isValidThemeAssetKey(eventId: string, objectKey: string): boolean {
  const pattern = new RegExp(
    `^events/${eventId}/theme/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(png|jpg|webp)$`
  );
  return pattern.test(objectKey);
}

async function resolveThemeArtworkKey(
  storage: ObjectStorage,
  eventId: string,
  key: string | null | undefined,
  label: string
): Promise<{ key?: string | null; url?: string | null; error?: string }> {
  if (key === undefined) return {};
  if (key === null) return { key: null, url: null };
  if (!isValidThemeAssetKey(eventId, key)) {
    return { error: `Invalid ${label} object key` };
  }

  const verifyError = await verifyUploadedObject(
    storage,
    key,
    ALLOWED_THEME_ASSET_MIME_TYPES,
    MAX_THEME_ASSET_BYTES,
    label
  );
  if (verifyError) {
    return { error: verifyError };
  }

  return { key, url: storage.getPublicUrl(key) };
}

export async function registerEventRoutes(
  app: FastifyInstance,
  store: DataStore,
  storage: ObjectStorage,
  hub: RealtimeHub,
  redis: Redis | null = null,
  options: EventRouteOptions = {}
): Promise<void> {
  const themeLimiter = new FixedWindowLimiter(redis);
  const requireHostAuth = options.requireHostAuth ?? defaultRequireHostAuth;

  app.get('/api/events', async () => {
    const events = await store.listEvents(12);
    return { items: events };
  });

  app.post('/api/events', async (request, reply) => {
    const parsed = createEventSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    try {
      const event = await store.createEvent(parsed.data);
      return reply.status(201).send(event);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        return reply.status(409).send({ error: 'That custom event URL is already taken.' });
      }
      throw err;
    }
  });

  app.get<{ Params: { slug: string } }>('/api/events/:slug', async (request, reply) => {
    const event = await store.getEventBySlug(request.params.slug);
    if (!event) {
      return reply.status(404).send({ error: 'Wedding event not found' });
    }
    return event;
  });

  app.post<{ Params: { slug: string } }>(
    '/api/events/:slug/theme/presign',
    { preHandler: [requireHostAuth] },
    async (request, reply) => {
      const ipLimit = await themeLimiter.consume(
        `rl:theme:ip:${request.ip}`,
        THEME_PRESIGN_IP_LIMIT,
        RATE_LIMIT_WINDOW_SEC
      );
      if (!ipLimit.allowed) {
        reply.header('Retry-After', String(ipLimit.retryAfterSec));
        return reply.status(429).send({ error: 'Too many theme upload requests. Please wait a moment.' });
      }

      const event = await store.getEventBySlug(request.params.slug);
      if (!event) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      const eventLimit = await themeLimiter.consume(
        `rl:theme:event:${event.id}`,
        THEME_PRESIGN_EVENT_LIMIT,
        RATE_LIMIT_WINDOW_SEC
      );
      if (!eventLimit.allowed) {
        reply.header('Retry-After', String(eventLimit.retryAfterSec));
        return reply.status(429).send({ error: 'Event theme upload limit reached. Please try again shortly.' });
      }

      const parsed = presignThemeAssetSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid theme asset upload request',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const presigned = await storage.createPresignedThemeAssetUpload({
        eventId: event.id,
        slot: parsed.data.slot,
        contentType: parsed.data.contentType,
        sizeBytes: parsed.data.sizeBytes,
      });

      return reply.status(201).send(presigned);
    }
  );

  app.patch<{ Params: { slug: string } }>(
    '/api/events/:slug/theme',
    { preHandler: [requireHostAuth] },
    async (request, reply) => {
      const event = await store.getEventBySlug(request.params.slug);
      if (!event) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      const parsed = updateEventThemeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid theme configuration',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const existing = event.themeConfig ?? {};
      const nextTheme: EventThemeConfig = { ...existing };

      if (parsed.data.album) {
        const { coverImageKey, ...albumFields } = parsed.data.album;
        const resolvedCover = await resolveThemeArtworkKey(
          storage,
          event.id,
          coverImageKey,
          'cover artwork'
        );
        if (resolvedCover.error) {
          return reply.status(400).send({ error: resolvedCover.error });
        }

        const nextAlbum: Partial<AlbumThemeConfig> = { ...(existing.album ?? {}) };
        if (albumFields.coverColor !== undefined) nextAlbum.coverColor = albumFields.coverColor;
        if (albumFields.spineColor !== undefined) nextAlbum.spineColor = albumFields.spineColor;
        if (albumFields.texture !== undefined) nextAlbum.texture = albumFields.texture;
        if (albumFields.fontStyle !== undefined) nextAlbum.fontStyle = albumFields.fontStyle;
        if (albumFields.subtitle !== undefined) nextAlbum.subtitle = albumFields.subtitle;
        if (resolvedCover.key !== undefined) {
          nextAlbum.coverImageKey = resolvedCover.key;
          nextAlbum.coverImageUrl = resolvedCover.url;
        }
        nextTheme.album = nextAlbum;
      }

      if (parsed.data.photobooth) {
        const { overlayImageKey, ...boothFields } = parsed.data.photobooth;
        const resolvedOverlay = await resolveThemeArtworkKey(
          storage,
          event.id,
          overlayImageKey,
          'overlay artwork'
        );
        if (resolvedOverlay.error) {
          return reply.status(400).send({ error: resolvedOverlay.error });
        }

        const nextBooth: Partial<PhotoboothThemeConfig> = { ...(existing.photobooth ?? {}) };
        if (boothFields.stripBgColor !== undefined) nextBooth.stripBgColor = boothFields.stripBgColor;
        if (boothFields.textColor !== undefined) nextBooth.textColor = boothFields.textColor;
        if (boothFields.frameCorners !== undefined) nextBooth.frameCorners = boothFields.frameCorners;
        if (boothFields.footerText !== undefined) nextBooth.footerText = boothFields.footerText;
        if (boothFields.showDate !== undefined) nextBooth.showDate = boothFields.showDate;
        if (resolvedOverlay.key !== undefined) {
          nextBooth.overlayImageKey = resolvedOverlay.key;
          nextBooth.overlayImageUrl = resolvedOverlay.url;
        }
        nextTheme.photobooth = nextBooth;
      }

      const updatedEvent = await store.updateEventTheme(event.id, nextTheme);
      if (!updatedEvent) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      await hub.publish(updatedEvent.id, {
        type: 'event.themeUpdated',
        themeConfig: updatedEvent.themeConfig ?? {},
      });

      return reply.status(200).send(updatedEvent);
    }
  );
}
