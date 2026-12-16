import crypto from 'node:crypto';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { Redis } from 'ioredis';
import type { ChipCheckoutResponse } from '@wedsnap/shared';
import { config } from '../config.js';
import type { DataStore } from '../db/store.js';
import type { RealtimeHub } from '../realtime/hub.js';
import { FixedWindowLimiter } from '../utils/rateLimiter.js';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: Buffer;
  }
}

const CHIP_PURCHASES_URL = 'https://gate.chip-in.asia/api/v1/purchases/';
const CHECKOUT_EVENT_LIMIT = 5;
const CHECKOUT_IP_LIMIT = 10;
const RATE_LIMIT_WINDOW_SEC = 60;
const WEBHOOK_BODY_LIMIT = 262_144; // 256 KB

interface ChipWebhookPayload {
  id?: unknown;
  event_type?: unknown;
  status?: unknown;
  is_test?: unknown;
  brand_id?: unknown;
  reference?: unknown;
  purchase?: {
    currency?: unknown;
    total?: unknown;
  };
}

export async function registerCheckoutRoutes(
  app: FastifyInstance,
  store: DataStore,
  hub: RealtimeHub,
  redis: Redis | null,
  requireHostAuth: preHandlerHookHandler
): Promise<void> {
  const checkoutLimiter = new FixedWindowLimiter(redis);

  app.post<{ Params: { slug: string } }>(
    '/api/events/:slug/checkout/chip',
    { preHandler: [requireHostAuth] },
    async (request, reply) => {
      const event = request.hostEvent!;
      const hostUser = request.hostUser!;

      const ipLimit = await checkoutLimiter.consume(
        `rl:checkout:ip:${request.ip}`,
        CHECKOUT_IP_LIMIT,
        RATE_LIMIT_WINDOW_SEC
      );
      if (!ipLimit.allowed) {
        reply.header('Retry-After', String(ipLimit.retryAfterSec));
        return reply.status(429).send({ error: 'Too many checkout requests. Please wait a moment.' });
      }

      const eventLimit = await checkoutLimiter.consume(
        `rl:checkout:event:${event.id}`,
        CHECKOUT_EVENT_LIMIT,
        RATE_LIMIT_WINDOW_SEC
      );
      if (!eventLimit.allowed) {
        reply.header('Retry-After', String(eventLimit.retryAfterSec));
        return reply.status(429).send({ error: 'Too many checkout attempts for this event.' });
      }

      if (event.paymentStatus === 'paid') {
        return reply.status(409).send({ error: 'Event is already unlocked' });
      }

      // Configured CHIP Merchant Checkout
      if (config.chip.brandId && config.chip.apiKey) {
        const slugEncoded = encodeURIComponent(event.slug);
        const baseAppUrl = config.appPublicUrl;
        const payload = {
          brand_id: config.chip.brandId,
          client: {
            email: hostUser.email || 'couple@wedsnap.app',
            full_name: hostUser.name || event.coupleNames,
          },
          purchase: {
            currency: 'MYR',
            products: [
              {
                name: 'WedSnap Wedding Event Unlock',
                price: config.chip.priceSen,
                quantity: 1,
              },
            ],
          },
          reference: event.id,
          success_redirect: `${baseAppUrl}/admin/events/${slugEncoded}?payment=success`,
          failure_redirect: `${baseAppUrl}/admin/events/${slugEncoded}?payment=failed`,
          cancel_redirect: `${baseAppUrl}/admin/events/${slugEncoded}?payment=cancelled`,
          success_callback: `${config.publicApiUrl}/api/webhooks/chip`,
        };

        const response = await fetch(CHIP_PURCHASES_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.chip.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10_000),
        });

        if (!response.ok) {
          request.log.error({ status: response.status, eventId: event.id }, 'CHIP purchase creation failed');
          return reply.status(502).send({ error: 'Unable to initiate CHIP checkout. Please try again.' });
        }

        const data = (await response.json()) as { id?: string; checkout_url?: string };
        if (!data.id || !data.checkout_url) {
          return reply.status(502).send({ error: 'Invalid response from payment provider' });
        }

        const result: ChipCheckoutResponse = {
          purchaseId: data.id,
          checkoutUrl: data.checkout_url,
          simulated: false,
          paymentStatus: 'draft',
        };
        return reply.status(201).send(result);
      }

      // Dev-only simulated unlock when CHIP keys are not configured (never active in production)
      if (!config.isProduction) {
        const purchaseId = `dev_sim_${crypto.randomUUID()}`;
        const updated = await store.markEventPaid(event.id, purchaseId, new Date().toISOString());
        if (!updated) {
          return reply.status(409).send({ error: 'Unable to unlock event' });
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

        const result: ChipCheckoutResponse = {
          purchaseId,
          checkoutUrl: null,
          simulated: true,
          paymentStatus: 'paid',
        };
        return reply.status(200).send(result);
      }

      return reply.status(503).send({ error: 'Payment provider is not configured' });
    }
  );

  // Encapsulated plugin for raw-body RSA-SHA256 CHIP webhook verification
  await app.register(async function chipWebhookPlugin(instance) {
    instance.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer', bodyLimit: WEBHOOK_BODY_LIMIT },
      (req, body, done) => {
        const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
        req.rawBody = buf;
        try {
          const parsed = buf.length > 0 ? JSON.parse(buf.toString('utf8')) : {};
          done(null, parsed);
        } catch (err) {
          done(err as Error, undefined);
        }
      }
    );

    instance.post('/api/webhooks/chip', async (request, reply) => {
      // Fail-closed if public key is missing
      if (!config.chip.webhookPublicKey) {
        return reply.status(503).send({ error: 'Webhook verification is not configured' });
      }

      const rawBody = request.rawBody;
      const sigHeader = request.headers['x-signature'];
      const signature = typeof sigHeader === 'string' ? sigHeader.trim() : '';

      if (!rawBody || rawBody.length === 0 || !signature) {
        return reply.status(401).send({ error: 'Missing webhook signature' });
      }

      let signatureValid = false;
      try {
        signatureValid = crypto.verify(
          'RSA-SHA256',
          rawBody,
          config.chip.webhookPublicKey,
          Buffer.from(signature, 'base64')
        );
      } catch {
        signatureValid = false;
      }

      if (!signatureValid) {
        return reply.status(401).send({ error: 'Invalid webhook signature' });
      }

      const payload = (request.body ?? {}) as ChipWebhookPayload;
      if (payload.event_type !== 'purchase.paid' || payload.status !== 'paid') {
        return reply.status(200).send({ ok: true, ignored: true });
      }

      // Reject sandbox/test payments in production
      if (config.isProduction && payload.is_test === true) {
        request.log.warn({ purchaseId: payload.id }, 'Rejected CHIP test webhook in production');
        return reply.status(200).send({ ok: true, ignored: true });
      }

      const purchaseId = typeof payload.id === 'string' ? payload.id.trim() : '';
      const reference = typeof payload.reference === 'string' ? payload.reference.trim() : '';
      const currency = payload.purchase?.currency;
      const total = payload.purchase?.total;

      if (!purchaseId || !reference) {
        return reply.status(400).send({ error: 'Missing purchase ID or event reference' });
      }

      if (currency !== 'MYR' || total !== config.chip.priceSen) {
        request.log.warn(
          { purchaseId, reference, currency, total, expected: config.chip.priceSen },
          'Rejected CHIP webhook due to currency/amount mismatch'
        );
        return reply.status(400).send({ error: 'Payment amount or currency mismatch' });
      }

      if (
        config.chip.brandId &&
        typeof payload.brand_id === 'string' &&
        payload.brand_id !== config.chip.brandId
      ) {
        request.log.warn({ purchaseId, brandId: payload.brand_id }, 'Rejected CHIP webhook brand mismatch');
        return reply.status(400).send({ error: 'Payment brand mismatch' });
      }

      const existing = await store.getEventById(reference);
      if (!existing) {
        return reply.status(404).send({ error: 'Event not found' });
      }

      try {
        const updated = await store.markEventPaid(existing.id, purchaseId, new Date().toISOString());
        if (!updated) {
          return reply.status(409).send({ error: 'Purchase ID conflict or event already unlocked' });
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

        return reply.status(200).send({ ok: true });
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === '23505') {
          return reply.status(409).send({ error: 'Purchase ID has already been used' });
        }
        throw err;
      }
    });
  });
}
