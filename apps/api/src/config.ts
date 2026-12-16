import crypto from 'node:crypto';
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
const dbDriver = (process.env.DB_DRIVER ?? 'memory') as 'memory' | 'postgres';

const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
const supabaseJwtSecret = process.env.SUPABASE_JWT_SECRET?.trim() ?? '';
const authMode: 'supabase' | 'local-dev' | 'unconfigured' =
  supabaseUrl || supabaseJwtSecret
    ? 'supabase'
    : !isProduction && dbDriver === 'memory'
      ? 'local-dev'
      : 'unconfigured';

const devAuthSecret =
  !isProduction && authMode === 'local-dev'
    ? process.env.DEV_AUTH_SECRET?.trim() || crypto.randomBytes(32).toString('hex')
    : '';

const uploadTokenSecret =
  process.env.UPLOAD_TOKEN_SECRET?.trim() ||
  supabaseJwtSecret ||
  (isProduction ? '' : 'wedsnap-dev-upload-secret');

const rawChipPriceSen = Number(process.env.CHIP_PRICE_SEN ?? process.env.CHIP_EVENT_PRICE_SEN ?? 4900);
const chipPriceSen =
  Number.isFinite(rawChipPriceSen) && rawChipPriceSen > 0 ? Math.floor(rawChipPriceSen) : 4900;

const ADMIN_EMAIL_FORBIDDEN_CHARS = /[\x00-\x1F\x7F\s*]/;

function parseAdminEmails(raw: string | undefined): ReadonlySet<string> {
  const emails = new Set<string>();
  if (!raw) return emails;
  for (const entry of raw.split(',')) {
    const normalized = entry.trim().toLowerCase();
    if (!normalized || ADMIN_EMAIL_FORBIDDEN_CHARS.test(normalized)) continue;
    const atIndex = normalized.indexOf('@');
    if (
      atIndex <= 0 ||
      atIndex === normalized.length - 1 ||
      normalized.indexOf('@', atIndex + 1) !== -1
    ) {
      continue;
    }
    emails.add(normalized);
  }
  return emails;
}

const adminEmails = parseAdminEmails(process.env.ADMIN_EMAILS);

const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:3000';
const corsOrigins: readonly string[] = corsOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const firstCorsOrigin = corsOrigins.find((origin) => origin !== '*');
const appPublicUrl =
  process.env.APP_PUBLIC_URL?.trim().replace(/\/+$/, '') ||
  (isProduction ? '' : firstCorsOrigin || 'http://localhost:3000');

export const config = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  corsOrigin,
  corsOrigins,
  appPublicUrl,
  publicApiUrl: (process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(
    /\/+$/,
    ''
  ),

  dbDriver,
  databaseUrl,
  databaseSsl: resolveDatabaseSsl(databaseUrl),
  databasePoolMax: Number.isFinite(rawPoolMax) && rawPoolMax > 0 ? Math.floor(rawPoolMax) : 50,

  redisUrl: process.env.REDIS_URL?.trim() ?? '',

  authMode,
  devAuthSecret,
  uploadTokenSecret,
  adminEmails,
  requirePaymentUnlock: process.env.REQUIRE_PAYMENT_UNLOCK === 'true',

  supabase: {
    url: supabaseUrl,
    jwtSecret: supabaseJwtSecret,
  },

  chip: {
    brandId: process.env.CHIP_BRAND_ID?.trim() ?? '',
    apiKey: process.env.CHIP_API_KEY?.trim() ?? '',
    webhookPublicKey: (process.env.CHIP_WEBHOOK_PUBLIC_KEY?.trim() ?? '').replace(/\\n/g, '\n'),
    priceSen: chipPriceSen,
  },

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

  if (config.authMode !== 'supabase') {
    errors.push('SUPABASE_URL or SUPABASE_JWT_SECRET is required in production');
  } else if (!config.supabase.url) {
    errors.push('SUPABASE_URL is required in production for JWT issuer verification');
  }

  if (!config.uploadTokenSecret) {
    errors.push('UPLOAD_TOKEN_SECRET (or SUPABASE_JWT_SECRET) is required in production');
  }

  if (config.dbDriver === 'memory') {
    errors.push('DB_DRIVER=memory is not allowed in production');
  }

  if (config.dbDriver === 'postgres' && !config.databaseUrl) {
    errors.push('DATABASE_URL is required in production when DB_DRIVER=postgres');
  }

  const chipAnyConfigured = Boolean(
    config.requirePaymentUnlock ||
      config.chip.brandId ||
      config.chip.apiKey ||
      config.chip.webhookPublicKey
  );
  if (chipAnyConfigured) {
    if (!config.chip.brandId) errors.push('CHIP_BRAND_ID is required when CHIP payments are enabled');
    if (!config.chip.apiKey) errors.push('CHIP_API_KEY is required when CHIP payments are enabled');
    if (!config.chip.webhookPublicKey) {
      errors.push('CHIP_WEBHOOK_PUBLIC_KEY is required when CHIP payments are enabled');
    }
    if (!config.appPublicUrl) errors.push('APP_PUBLIC_URL is required when CHIP payments are enabled');
  }

  if (config.storageDriver === 's3') {
    if (!config.s3.accessKeyId) errors.push('S3_ACCESS_KEY_ID is required when STORAGE_DRIVER=s3');
    if (!config.s3.secretAccessKey) errors.push('S3_SECRET_ACCESS_KEY is required when STORAGE_DRIVER=s3');
    if (!config.s3.bucket) errors.push('S3_BUCKET is required when STORAGE_DRIVER=s3');
    if (!config.s3.publicBaseUrl) errors.push('S3_PUBLIC_BASE_URL is required when STORAGE_DRIVER=s3');
  }

  if (config.corsOrigins.length === 0 || config.corsOrigins.includes('*')) {
    errors.push('CORS_ORIGIN must specify explicit allowed origin(s) in production (wildcard "*" is rejected)');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid production configuration:\n- ${errors.join('\n- ')}`);
  }
}
