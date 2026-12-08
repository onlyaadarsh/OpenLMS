import type { PublicCourseItem } from '@/lib/server/tenant-api';

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolveTenantBaseUrl(params: {
  requestHeaders: { get(name: string): string | null };
  tenantHost?: string;
  basePath?: string;
}): string {
  const protoHeader = params.requestHeaders.get('x-forwarded-proto');
  const forwardedHost = params.requestHeaders.get('x-forwarded-host');
  const hostHeader = params.requestHeaders.get('host');
  const basePath = (params.basePath || '').replace(/\/$/, '');

  if (basePath && (forwardedHost || hostHeader)) {
    const proto = protoHeader || 'http';
    const host = (forwardedHost || hostHeader || 'localhost:3000').split(',')[0].trim();
    return `${proto}://${host}${basePath}`;
  }

  const host = (
    params.requestHeaders.get('x-tenant-host') ||
    forwardedHost ||
    hostHeader ||
    params.tenantHost ||
    'localhost:3000'
  )
    .split(',')[0]
    .trim();

  const isLocal =
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1') ||
    host.endsWith('.local') ||
    host.endsWith('.localhost');
  const protocol = protoHeader || (isLocal ? 'http' : 'https');
  return `${protocol}://${host}${basePath}`;
}

export function buildCourseJsonLd(params: {
  course: PublicCourseItem;
  brandName: string;
  courseUrl: string;
}): Record<string, unknown> {
  const { course, brandName, courseUrl } = params;
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.title,
    description: course.subtitle || course.description,
    url: courseUrl,
    inLanguage: course.language || 'en',
    image: course.thumbnail_url ? [course.thumbnail_url] : undefined,
    provider: {
      '@type': 'Organization',
      name: brandName,
    },
    offers: {
      '@type': 'Offer',
      category: course.access_type === 'free' ? 'Free' : 'Paid',
      price: course.access_type === 'free' ? 0 : course.price,
      priceCurrency: (course.currency || 'USD').toUpperCase(),
      availability: 'https://schema.org/InStock',
      url: courseUrl,
    },
  };
}

export function serializeJsonLdSafe(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildTenantSitemapXml(params: {
  baseUrl: string;
  courses: PublicCourseItem[];
}): string {
  const origin = params.baseUrl.replace(/\/$/, '');
  const nowIso = new Date().toISOString();

  const entries: Array<{ loc: string; priority: string; changefreq: string }> = [
    { loc: origin, priority: '1.0', changefreq: 'daily' },
    { loc: `${origin}/courses`, priority: '0.9', changefreq: 'daily' },
    ...params.courses.map((course) => ({
      loc: `${origin}/courses/${encodeURIComponent(course.slug)}`,
      priority: '0.8',
      changefreq: 'weekly',
    })),
  ];

  const urlsXml = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${nowIso}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>`;
}

export function buildTenantRobotsTxt(baseUrl: string): string {
  const origin = baseUrl.replace(/\/$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /studio',
    'Disallow: /my-learning',
    'Disallow: /learn',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
  ].join('\n');
}
