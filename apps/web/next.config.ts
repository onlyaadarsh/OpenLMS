import type { NextConfig } from 'next';

const apiUrl =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000';

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  transpilePackages: ['@openlms/types', '@openlms/theme'],
  images: {
    unoptimized: true,
  },
  experimental: {
    proxyTimeout: 120_000,
    middlewareClientMaxBodySize: '100mb',
  },
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
