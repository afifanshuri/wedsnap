import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
  publicApiUrl: process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`,

  dbDriver: (process.env.DB_DRIVER ?? 'memory') as 'memory' | 'postgres',
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://wedsnap:wedsnap_dev_password@localhost:5432/wedsnap',
  databasePoolMax: Number(process.env.DATABASE_POOL_MAX ?? 50),

  redisUrl: process.env.REDIS_URL ?? '',

  storageDriver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
  localUploadDir: path.resolve(__dirname, '..', 'uploads'),

  s3: {
    endpoint: process.env.S3_ENDPOINT || undefined,
    region: process.env.S3_REGION ?? 'us-east-1',
    bucket: process.env.S3_BUCKET ?? 'wedsnap-media',
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL ?? '',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  },
} as const;
