import type { FastifyInstance } from 'fastify';
import { createEventSchema } from '@wedsnap/shared';
import type { DataStore } from '../db/store.js';

export async function registerEventRoutes(app: FastifyInstance, store: DataStore): Promise<void> {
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
}
