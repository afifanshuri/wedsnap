import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { authLoginSchema, authRegisterSchema } from '@wedsnap/shared';
import { LocalDevAuthStore } from '../auth/hostAuth.js';
import { config } from '../config.js';
import type { DataStore } from '../db/store.js';

export async function registerAuthRoutes(
  app: FastifyInstance,
  store: DataStore,
  requireAuth: preHandlerHookHandler
): Promise<void> {
  // Active in both Supabase and local-dev modes
  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const user = request.hostUser!;
    try {
      await store.upsertHostProfile(user);
    } catch (err) {
      request.log.warn({ err, userId: user.id }, 'Failed to sync host profile');
    }
    return { user };
  });

  // Fail-closed: dev auth routes are NEVER registered in production, Postgres, or Supabase mode
  if (config.isProduction || config.dbDriver !== 'memory' || config.authMode !== 'local-dev') {
    return;
  }

  const devAuthStore = new LocalDevAuthStore();
  const authRateLimit = {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute',
      },
    },
  };

  app.post('/api/auth/register', authRateLimit, async (request, reply) => {
    const parsed = authRegisterSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    try {
      const session = await devAuthStore.register(
        parsed.data.email,
        parsed.data.password,
        parsed.data.name
      );
      await store.upsertHostProfile(session.user);
      return reply.status(201).send(session);
    } catch (err) {
      if (err instanceof Error && err.message === 'ACCOUNT_EXISTS') {
        return reply.status(409).send({ error: 'An account with this email already exists' });
      }
      if (err instanceof Error && err.message === 'DEV_ACCOUNT_LIMIT') {
        return reply.status(429).send({ error: 'Local dev account limit reached' });
      }
      throw err;
    }
  });

  app.post('/api/auth/login', authRateLimit, async (request, reply) => {
    const parsed = authLoginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const session = await devAuthStore.login(parsed.data.email, parsed.data.password);
    if (!session) {
      return reply.status(401).send({ error: 'Invalid email or password' });
    }

    await store.upsertHostProfile(session.user);
    return reply.status(200).send(session);
  });

  app.post('/api/auth/demo', authRateLimit, async (_request, reply) => {
    const session = devAuthStore.getDemoSession();
    await store.upsertHostProfile(session.user);
    return reply.status(200).send(session);
  });

  app.post('/api/auth/demo-admin', authRateLimit, async (_request, reply) => {
    const session = devAuthStore.getDemoAdminSession();
    await store.upsertHostProfile(session.user);
    return reply.status(200).send(session);
  });

  app.post('/api/auth/logout', async (_request, reply) => {
    return reply.status(204).send();
  });
}
