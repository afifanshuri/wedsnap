import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import {
  PAYMENT_STATUSES,
  adminUpdateEventSchema,
  type AdminDeleteEventResponse,
  type AdminEventsResponse,
  type AdminOverviewResponse,
  type AdminUsersResponse,
} from '@wedsnap/shared';
import { DEMO_ADMIN_USER_ID, resolveUserRole } from '../auth/hostAuth.js';
import { config } from '../config.js';
import type { DataStore } from '../db/store.js';
import type { RealtimeHub } from '../realtime/hub.js';
import type { ObjectStorage } from '../storage/objectStore.js';

const HEALTH_PROBE_TIMEOUT_MS = 2_000;
const STORAGE_DELETE_BATCH_SIZE = 10;

const adminEventsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function deleteObjectsInBatches(
  storage: ObjectStorage,
  objectKeys: string[]
): Promise<{ errors: number; sampleMessage?: string }> {
  const keys = objectKeys.filter((key) => Boolean(key) && !key.startsWith('demo/'));
  let errors = 0;
  let sampleMessage: string | undefined;

  for (let i = 0; i < keys.length; i += STORAGE_DELETE_BATCH_SIZE) {
    const batch = keys.slice(i, i + STORAGE_DELETE_BATCH_SIZE);
    const results = await Promise.allSettled(batch.map((key) => storage.deleteObject(key)));
    for (const res of results) {
      if (res.status === 'rejected') {
        errors += 1;
        if (!sampleMessage) {
          sampleMessage = res.reason instanceof Error ? res.reason.message : 'Storage delete failed';
        }
      }
    }
  }

  return { errors, sampleMessage };
}

export async function registerAdminRoutes(
  app: FastifyInstance,
  store: DataStore,
  storage: ObjectStorage,
  hub: RealtimeHub,
  redis: Redis | null,
  requireAdminAuth: preHandlerHookHandler
): Promise<void> {
  const readRateLimit = { max: 120, timeWindow: '1 minute' };
  const mutateRateLimit = { max: 30, timeWindow: '1 minute' };

  await app.register(
    async (adminApp) => {
      adminApp.addHook('onSend', async (_request, reply, payload) => {
        reply.header('Cache-Control', 'no-store');
        return payload;
      });

      adminApp.get(
        '/overview',
        { preHandler: [requireAdminAuth], config: { rateLimit: readRateLimit } },
        async (): Promise<AdminOverviewResponse> => {
          const [metrics, dbOk, redisStatus, storageStatus] = await Promise.all([
            store.getPlatformOverview(config.chip.priceSen),
            withTimeout(store.ping(), HEALTH_PROBE_TIMEOUT_MS, false),
            !config.redisUrl
              ? Promise.resolve<'disabled'>('disabled')
              : redis
                ? withTimeout(
                    redis.ping().then((res) => (res === 'PONG' ? ('ok' as const) : ('down' as const))),
                    HEALTH_PROBE_TIMEOUT_MS,
                    'down' as const
                  )
                : Promise.resolve<'down'>('down'),
            config.storageDriver === 'local'
              ? Promise.resolve<'local'>('local')
              : withTimeout(
                  storage.headObject('__health_probe__').then(() => 'ok' as const),
                  HEALTH_PROBE_TIMEOUT_MS,
                  'down' as const
                ),
          ]);

          return {
            metrics,
            health: {
              db: dbOk ? 'ok' : 'down',
              redis: redisStatus,
              storage: storageStatus,
              dbDriver: config.dbDriver,
              storageDriver: config.storageDriver,
              authMode: config.authMode,
              uptimeSec: Math.floor(process.uptime()),
              timestamp: new Date().toISOString(),
            },
          };
        }
      );

      adminApp.get(
        '/events',
        { preHandler: [requireAdminAuth], config: { rateLimit: readRateLimit } },
        async (request, reply): Promise<AdminEventsResponse> => {
          const parsed = adminEventsQuerySchema.safeParse(request.query);
          if (!parsed.success) {
            return reply.status(400).send({
              error: 'Invalid query parameters',
              details: parsed.error.flatten().fieldErrors,
            });
          }

          return store.listAllEventsAdmin(parsed.data);
        }
      );

      adminApp.patch<{ Params: { slug: string } }>(
        '/events/:slug',
        { preHandler: [requireAdminAuth], config: { rateLimit: mutateRateLimit } },
        async (request, reply) => {
          const parsed = adminUpdateEventSchema.safeParse(request.body);
          if (!parsed.success) {
            return reply.status(400).send({
              error: 'Invalid admin event update payload',
              details: parsed.error.flatten().fieldErrors,
            });
          }

          const existing = await store.getEventBySlug(request.params.slug);
          if (!existing) {
            return reply.status(404).send({ error: 'Wedding event not found' });
          }

          const before = {
            paymentStatus: existing.paymentStatus ?? 'paid',
            uploadsLocked: Boolean(existing.uploadsLocked),
            paidAt: existing.paidAt ?? null,
          };

          const updated = await store.adminUpdateEvent(existing.slug, parsed.data);
          if (!updated) {
            return reply.status(404).send({ error: 'Wedding event not found' });
          }

          const after = {
            paymentStatus: updated.paymentStatus ?? 'paid',
            uploadsLocked: Boolean(updated.uploadsLocked),
            paidAt: updated.paidAt ?? null,
          };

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

          request.log.info(
            {
              audit: true,
              action: 'admin.event.updated',
              actorId: request.hostUser!.id,
              actorEmail: request.hostUser!.email,
              targetEventId: updated.id,
              targetSlug: updated.slug,
              before,
              after,
              timestamp: new Date().toISOString(),
              ip: request.ip,
              reqId: request.id,
            },
            'Admin updated wedding event'
          );

          return reply.status(200).send(updated);
        }
      );

      adminApp.delete<{ Params: { slug: string } }>(
        '/events/:slug',
        { preHandler: [requireAdminAuth], config: { rateLimit: mutateRateLimit } },
        async (request, reply): Promise<AdminDeleteEventResponse> => {
          const existing = await store.getEventBySlug(request.params.slug);
          if (!existing) {
            return reply.status(404).send({ error: 'Wedding event not found' });
          }

          const deleted = await store.deleteEvent(existing.id);
          if (!deleted) {
            return reply.status(404).send({ error: 'Wedding event not found' });
          }

          const cleanup = await deleteObjectsInBatches(storage, deleted.objectKeys);
          if (cleanup.errors > 0) {
            request.log.warn(
              {
                targetEventId: deleted.event.id,
                targetSlug: deleted.event.slug,
                storageCleanupErrors: cleanup.errors,
                sampleError: cleanup.sampleMessage,
              },
              'Some media objects failed to delete during admin event cleanup'
            );
          }

          request.log.info(
            {
              audit: true,
              action: 'admin.event.deleted',
              actorId: request.hostUser!.id,
              actorEmail: request.hostUser!.email,
              targetEventId: deleted.event.id,
              targetSlug: deleted.event.slug,
              before: {
                title: deleted.event.title,
                coupleNames: deleted.event.coupleNames,
                paymentStatus: deleted.event.paymentStatus ?? 'paid',
                photoCount: deleted.event.photoCount,
              },
              after: {
                deletedMediaCount: deleted.deletedMediaCount,
                storageCleanupErrors: cleanup.errors,
              },
              timestamp: new Date().toISOString(),
              ip: request.ip,
              reqId: request.id,
            },
            'Admin deleted wedding event'
          );

          return reply.status(200).send({
            deleted: true,
            slug: deleted.event.slug,
            deletedMediaCount: deleted.deletedMediaCount,
            storageCleanupErrors: cleanup.errors,
          });
        }
      );

      adminApp.get(
        '/users',
        { preHandler: [requireAdminAuth], config: { rateLimit: readRateLimit } },
        async (): Promise<AdminUsersResponse> => {
          const items = await store.listAllUsersAdmin((id, email) =>
            resolveUserRole(email, { isDemoAdmin: id === DEMO_ADMIN_USER_ID })
          );
          return { items, total: items.length };
        }
      );
    },
    { prefix: '/api/admin' }
  );
}
