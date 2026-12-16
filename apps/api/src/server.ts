import fs from 'node:fs/promises';
import Fastify from 'fastify';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { Redis } from 'ioredis';
import {
  createOptionalAuth,
  createRequireAdminAuth,
  createRequireAuth,
  createRequireHostAuth,
} from './auth/hostAuth.js';
import { config, validateConfig } from './config.js';
import { createStore } from './db/store.js';
import { RealtimeHub } from './realtime/hub.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerCheckoutRoutes } from './routes/checkout.js';
import { registerEventRoutes } from './routes/events.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerPhotoRoutes } from './routes/photos.js';
import { createObjectStorage } from './storage/objectStore.js';

async function buildServer() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    trustProxy: true,
  });

  // Optional Redis connections (for distributed rate-limiting, caching, and Pub/Sub across replicas)
  let redis: Redis | null = null;
  let redisSub: Redis | null = null;

  if (config.redisUrl) {
    try {
      redis = new Redis(config.redisUrl, {
        maxRetriesPerRequest: 2,
        lazyConnect: true,
      });
      await redis.connect();
      redisSub = redis.duplicate();
      await redisSub.connect();
      app.log.info('Connected to Redis for caching, rate limiting, and pub/sub');
    } catch (err) {
      app.log.warn({ err }, 'Redis unavailable — falling back to single-instance memory mode');
      redis?.disconnect();
      redisSub?.disconnect();
      redis = null;
      redisSub = null;
    }
  }

  await app.register(helmet, {
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  await app.register(cors, {
    origin: config.corsOrigins.includes('*') ? true : [...config.corsOrigins],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  await app.register(compress, { global: true });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    redis: redis ?? undefined,
  });

  if (config.storageDriver === 'local') {
    await fs.mkdir(config.localUploadDir, { recursive: true });
    await app.register(fastifyStatic, {
      root: config.localUploadDir,
      prefix: '/uploads/',
      maxAge: '30d',
      immutable: true,
    });
  }

  const store = createStore(redis);
  const storage = createObjectStorage();
  const hub = new RealtimeHub(redis, redisSub);

  const requireAuth = createRequireAuth();
  const optionalAuth = createOptionalAuth();
  const requireHostAuth = createRequireHostAuth(store);
  const requireAdminAuth = createRequireAdminAuth();

  await registerHealthRoutes(app, store, redis);
  await registerAuthRoutes(app, store, requireAuth);
  await registerEventRoutes(app, store, storage, hub, redis, {
    requireAuth,
    optionalAuth,
    requireHostAuth,
  });
  await registerPhotoRoutes(app, store, storage, hub, redis, requireHostAuth);
  await registerCheckoutRoutes(app, store, hub, redis, requireHostAuth);
  await registerAdminRoutes(app, store, storage, hub, redis, requireAdminAuth);

  app.setErrorHandler((err, request, reply) => {
    const statusCode =
      typeof (err as { statusCode?: unknown }).statusCode === 'number' &&
      (err as { statusCode: number }).statusCode >= 400
        ? (err as { statusCode: number }).statusCode
        : 500;

    if (statusCode >= 500) {
      request.log.error({ err }, 'Unhandled server error');
      const message = config.isProduction
        ? 'Internal server error'
        : err instanceof Error
          ? err.message
          : 'Internal server error';
      return reply.status(statusCode).send({ error: message });
    }

    const message = err instanceof Error ? err.message : 'Request error';
    return reply.status(statusCode).send({ error: message });
  });

  app.addHook('onClose', async () => {
    await store.close();
    redis?.disconnect();
    redisSub?.disconnect();
  });

  return app;
}

const SHUTDOWN_TIMEOUT_MS = 10_000;

validateConfig();
const app = await buildServer();

let shuttingDown = false;
function registerShutdown(signal: NodeJS.Signals): void {
  process.once(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'Graceful shutdown initiated');

    const forceExitTimer = setTimeout(() => {
      app.log.error({ signal }, 'Graceful shutdown timed out; forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    app
      .close()
      .then(() => {
        clearTimeout(forceExitTimer);
        app.log.info('WedSnap API shut down cleanly');
        process.exit(0);
      })
      .catch((err) => {
        clearTimeout(forceExitTimer);
        app.log.error({ err }, 'Error during graceful shutdown');
        process.exit(1);
      });
  });
}

registerShutdown('SIGTERM');
registerShutdown('SIGINT');

try {
  await app.listen({ port: config.port, host: config.host });
  app.log.info(
    `WedSnap API ready at http://localhost:${config.port} (db=${config.dbDriver}, storage=${config.storageDriver})`
  );
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
