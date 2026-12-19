import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@openlms/types'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
