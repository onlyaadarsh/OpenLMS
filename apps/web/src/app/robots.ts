import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const rootDomain =
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
    process.env.PLATFORM_BASE_DOMAIN ||
    'openlms.local';
  const protocol =
    process.env.NODE_ENV === 'production' ? 'https' : 'http';

  return {
    rules: {
      userAgent: '*',
      allow: '/',
    },
    sitemap: `${protocol}://${rootDomain}/sitemap.xml`,
  };
}
