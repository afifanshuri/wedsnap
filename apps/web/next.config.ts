import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@wedsnap/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
