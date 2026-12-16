import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { Redis } from 'ioredis';
import {
  ALLOWED_THEME_ASSET_MIME_TYPES,
  MAX_THEME_ASSET_BYTES,
  createEventSchema,
  presignThemeAssetSchema,
  updateEventSchema,
  updateEventThemeSchema,
  type AlbumThemeConfig,
  type EventThemeConfig,
  type PhotoboothThemeConfig,
} from '@wedsnap/shared';
import { config } from '../config.js';
import { toPublicEvent, type DataStore } from '../db/store.js';
import type { RealtimeHub } from '../realtime/hub.js';
import { verifyUploadedObject, type ObjectStorage } from '../storage/objectStore.js';
import { FixedWindowLimiter } from '../utils/rateLimiter.js';

const THEME_PRESIGN_IP_LIMIT = 20;
const THEME_PRESIGN_EVENT_LIMIT = 60;
const CREATE_EVENT_USER_LIMIT = 10;
const RATE_LIMIT_WINDOW_SEC = 60;

export interface EventRouteAuthGuards {
  requireAuth: preHandlerHookHandler;
  optionalAuth: preHandlerHookHandler;
  requireHostAuth: preHandlerHookHandler;
}

/** Return a shallow copy of `source` omitting keys whose value is `undefined` (preserving `null`). */
function pickDefined<T extends object>(source: T): Partial<T> {
  const defined: Partial<T> = {};
  for (const key of Object.keys(source) as (keyof T)[]) {
    if (source[key] !== undefined) {
      defined[key] = source[key];
    }
  }
  return defined;
}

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
  redis: Redis | null,
  auth: EventRouteAuthGuards
): Promise<void> {
  const limiter = new FixedWindowLimiter(redis);
  const { requireAuth, optionalAuth, requireHostAuth } = auth;

  app.get('/api/events', async () => {
    const events = await store.listEvents(12);
    return { items: events.map(toPublicEvent) };
  });

  app.get('/api/host/events', { preHandler: [requireAuth] }, async (request) => {
    const items = await store.listHostEvents(request.hostUser!.id);
    return { items };
  });

  app.post(
    '/api/events',
    {
      preHandler: [config.isProduction ? requireAuth : optionalAuth],
      config: {
        rateLimit: {
          max: CREATE_EVENT_USER_LIMIT,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const rateKey = request.hostUser
        ? `rl:event:create:user:${request.hostUser.id}`
        : `rl:event:create:ip:${request.ip}`;
      const limitCheck = await limiter.consume(rateKey, CREATE_EVENT_USER_LIMIT, RATE_LIMIT_WINDOW_SEC);
      if (!limitCheck.allowed) {
        reply.header('Retry-After', String(limitCheck.retryAfterSec));
        return reply.status(429).send({ error: 'Too many events created. Please wait a moment.' });
      }

      const parsed = createEventSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Validation failed',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      if (request.hostUser?.role === 'couple') {
        const existingEvent = await store.findEventByHostUserId(request.hostUser.id);
        if (existingEvent) {
          return reply.status(409).send({
            error: 'You already have a wedding gallery.',
            slug: existingEvent.slug,
          });
        }
      }

      try {
        const paymentStatus = config.isProduction || config.requirePaymentUnlock ? 'draft' : 'paid';
        const event = await store.createEvent(parsed.data, {
          hostUserId: request.hostUser?.id ?? null,
          paymentStatus,
        });
        if (request.hostUser) {
          await store.upsertHostProfile(request.hostUser).catch((err) => {
            request.log.warn({ err, userId: request.hostUser?.id }, 'Failed to sync host profile');
          });
        }
        return reply.status(201).send(request.hostUser ? event : toPublicEvent(event));
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === '23505') {
          return reply.status(409).send({ error: 'That custom event URL is already taken.' });
        }
        throw err;
      }
    }
  );

  app.get<{ Params: { slug: string } }>('/api/events/:slug', async (request, reply) => {
    const event = await store.getEventBySlug(request.params.slug);
    if (!event) {
      return reply.status(404).send({ error: 'Wedding event not found' });
    }
    return toPublicEvent(event);
  });

  app.patch<{ Params: { slug: string } }>(
    '/api/events/:slug',
    { preHandler: [requireHostAuth] },
    async (request, reply) => {
      const event = request.hostEvent!;
      const parsed = updateEventSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid event update payload',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const updated = await store.updateEvent(event.id, parsed.data);
      if (!updated) {
        return reply.status(404).send({ error: 'Wedding event not found' });
      }

      await hub.publish(updated.id, {
        type: 'event.updated',
        event: {
          title: updated.title,
          coupleNames: updated.coupleNames,
          eventDate: updated.eventDate,
          location: updated.location,
          welcomeMessage: updated.welcomeMessage,
          uploadsLocked: updated.uploadsLocked,
          paymentStatus: updated.paymentStatus,
        },
      });

      return reply.status(200).send(updated);
    }
  );

  app.post<{ Params: { slug: string } }>(
    '/api/events/:slug/theme/presign',
    { preHandler: [requireHostAuth] },
    async (request, reply) => {
      const ipLimit = await limiter.consume(
        `rl:theme:ip:${request.ip}`,
        THEME_PRESIGN_IP_LIMIT,
        RATE_LIMIT_WINDOW_SEC
      );
      if (!ipLimit.allowed) {
        reply.header('Retry-After', String(ipLimit.retryAfterSec));
        return reply.status(429).send({ error: 'Too many theme upload requests. Please wait a moment.' });
      }

      const event = request.hostEvent!;

      const eventLimit = await limiter.consume(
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
      const event = request.hostEvent!;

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

        const nextAlbum: Partial<AlbumThemeConfig> = {
          ...(existing.album ?? {}),
          ...pickDefined(albumFields),
        };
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

        const nextBooth: Partial<PhotoboothThemeConfig> = {
          ...(existing.photobooth ?? {}),
          ...pickDefined(boothFields),
        };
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
