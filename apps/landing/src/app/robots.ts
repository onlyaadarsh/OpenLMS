import type { MetadataRoute } from 'next';
import { themeConfig } from '../../theme.config';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = themeConfig.brand.websiteUrl.replace(/\/$/, '');
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
