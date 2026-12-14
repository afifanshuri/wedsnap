import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';

export async function registerHealthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => ({
    status: 'ok',
    service: 'wedsnap-api',
    dbDriver: config.dbDriver,
    storageDriver: config.storageDriver,
    timestamp: new Date().toISOString(),
  }));
}
