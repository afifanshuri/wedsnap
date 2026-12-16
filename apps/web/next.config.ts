import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';

function getOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).origin;
  } catch {
    return rawUrl;
  }
}

const apiOrigin = getOrigin(process.env.NEXT_PUBLIC_API_URL);

function buildSources(sources: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(sources.filter((value): value is string => Boolean(value)))
  );
}

const apiSources = [apiOrigin, ...(!isProd ? ['http://localhost:4000'] : [])];

const imgSources = buildSources(["'self'", 'data:', 'blob:', ...apiSources, 'https:']);
const mediaSources = buildSources(["'self'", 'blob:', ...apiSources, 'https:']);
const connectSources = buildSources(["'self'", ...apiSources, 'https:']);

const cspDirectives = [
  "default-src 'self'",
  isProd
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src ${imgSources.join(' ')}`,
  `media-src ${mediaSources.join(' ')}`,
  `connect-src ${connectSources.join(' ')}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
  ...(isProd
    ? [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains; preload',
        },
      ]
    : []),
  { key: 'Content-Security-Policy', value: cspDirectives },
];

const nextConfig: NextConfig = {
  transpilePackages: ['@wedsnap/shared'],
  images: {
    // Keep unoptimized: true so arbitrary R2 and local /api/uploads/local/* URLs render reliably via <img>;
    // formats are configured for future-ready Next/Image optimization if remotePatterns are enabled later.
    formats: ['image/avif', 'image/webp'],
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
