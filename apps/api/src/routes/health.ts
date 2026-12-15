import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';
import { config } from '../config.js';
import type { DataStore } from '../db/store.js';

const HEALTH_PROBE_TIMEOUT_MS = 2_000;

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

export async function registerHealthRoutes(
  app: FastifyInstance,
  store: DataStore,
  redis: Redis | null
): Promise<void> {
  app.get('/health', async (_request, reply) => {
    const dbOk = await withTimeout(store.ping(), HEALTH_PROBE_TIMEOUT_MS, false);

    let redisStatus: 'ok' | 'down' | 'disabled' = 'disabled';
    let redisOk = true;
    if (config.redisUrl) {
      redisOk = redis
        ? await withTimeout(
            redis.ping().then((res) => res === 'PONG'),
            HEALTH_PROBE_TIMEOUT_MS,
            false
          )
        : false;
      redisStatus = redisOk ? 'ok' : 'down';
    }

    const healthy = dbOk && redisOk;
    return reply.status(healthy ? 200 : 503).send({
      status: healthy ? 'ok' : 'degraded',
      service: 'wedsnap-api',
      db: dbOk ? 'ok' : 'down',
      redis: redisStatus,
      dbDriver: config.dbDriver,
      storageDriver: config.storageDriver,
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });
}
