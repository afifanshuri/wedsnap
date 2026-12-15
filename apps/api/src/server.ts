import fs from 'node:fs/promises';
import Fastify from 'fastify';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { Redis } from 'ioredis';
import { config, validateConfig } from './config.js';
import { createStore } from './db/store.js';
import { RealtimeHub } from './realtime/hub.js';
import { registerEventRoutes } from './routes/events.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerPhotoRoutes } from './routes/photos.js';
import { createObjectStorage } from './storage/objectStore.js';

async function buildServer() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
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
    origin:
      config.corsOrigin === '*'
        ? true
        : config.corsOrigin
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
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

  await registerHealthRoutes(app, store, redis);
  await registerEventRoutes(app, store, storage, hub, redis);
  await registerPhotoRoutes(app, store, storage, hub, redis);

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
