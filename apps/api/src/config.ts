import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const { hostname } = new URL(rawUrl);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

function resolveDatabaseSsl(databaseUrl: string): boolean {
  if (process.env.DATABASE_SSL === 'true') return true;
  if (process.env.DATABASE_SSL === 'false') return false;
  return isProduction && Boolean(databaseUrl) && !isLocalhostUrl(databaseUrl);
}

const rawPoolMax = Number(process.env.DATABASE_POOL_MAX ?? 50);
const databaseUrl =
  process.env.DATABASE_URL?.trim() ||
  (isProduction ? '' : 'postgres://wedsnap:wedsnap_dev_password@localhost:5432/wedsnap');

export const config = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
  publicApiUrl: process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`,

  dbDriver: (process.env.DB_DRIVER ?? 'memory') as 'memory' | 'postgres',
  databaseUrl,
  databaseSsl: resolveDatabaseSsl(databaseUrl),
  databasePoolMax: Number.isFinite(rawPoolMax) && rawPoolMax > 0 ? Math.floor(rawPoolMax) : 50,

  redisUrl: process.env.REDIS_URL?.trim() ?? '',

  storageDriver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
  localUploadDir: path.resolve(__dirname, '..', 'uploads'),

  s3: {
    endpoint: process.env.S3_ENDPOINT || undefined,
    region: process.env.S3_REGION ?? 'us-east-1',
    bucket: process.env.S3_BUCKET?.trim() || (isProduction ? '' : 'wedsnap-media'),
    accessKeyId: process.env.S3_ACCESS_KEY_ID?.trim() ?? '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim() ?? '',
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL?.trim() ?? '',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  },
} as const;

export function validateConfig(): void {
  if (!config.isProduction) return;

  const errors: string[] = [];

  if (config.dbDriver === 'postgres' && !config.databaseUrl) {
    errors.push('DATABASE_URL is required in production when DB_DRIVER=postgres');
  }

  if (config.storageDriver === 's3') {
    if (!config.s3.accessKeyId) errors.push('S3_ACCESS_KEY_ID is required when STORAGE_DRIVER=s3');
    if (!config.s3.secretAccessKey) errors.push('S3_SECRET_ACCESS_KEY is required when STORAGE_DRIVER=s3');
    if (!config.s3.bucket) errors.push('S3_BUCKET is required when STORAGE_DRIVER=s3');
    if (!config.s3.publicBaseUrl) errors.push('S3_PUBLIC_BASE_URL is required when STORAGE_DRIVER=s3');
  }

  const origins = config.corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0 || origins.includes('*')) {
    errors.push('CORS_ORIGIN must specify explicit allowed origin(s) in production (wildcard "*" is rejected)');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid production configuration:\n- ${errors.join('\n- ')}`);
  }
}
