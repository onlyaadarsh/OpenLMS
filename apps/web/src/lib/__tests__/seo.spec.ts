import { describe, expect, it } from 'vitest';
import {
  buildCourseJsonLd,
  buildTenantRobotsTxt,
  buildTenantSitemapXml,
  resolveTenantBaseUrl,
  serializeJsonLdSafe,
} from '../server/seo';

describe('Tenant SEO, JSON-LD, Sitemap & Robots helpers', () => {
  it('resolves canonical URLs across custom domains and /site/<slug> paths', () => {
    expect(
      resolveTenantBaseUrl({
        requestHeaders: new Headers({
          'x-tenant-host': 'learn.acme.com',
          'x-forwarded-proto': 'https',
        }),
        basePath: '',
      }),
    ).toBe('https://learn.acme.com');

    expect(
      resolveTenantBaseUrl({
        requestHeaders: new Headers({
          host: 'localhost:3000',
        }),
        basePath: '/site/acme',
      }),
    ).toBe('http://localhost:3000/site/acme');
  });

  it('builds Schema.org Course JSON-LD and escapes script tags safely', () => {
    const ld = buildCourseJsonLd({
      brandName: 'Acme Academy',
      courseUrl: 'https://learn.acme.com/courses/ai-design',
      course: {
        _id: 'c1',
        slug: 'ai-design',
        title: 'AI Design </script><script>alert(1)</script>',
        subtitle: 'Applied systems',
        description: 'Deep dive',
        category: 'Design',
        tags: [],
        level: 'intermediate',
        language: 'en',
        access_type: 'paid',
        price: 149,
        currency: 'USD',
        total_enrollments: 40,
        total_lessons: 12,
      },
    });

    const serialized = serializeJsonLdSafe(ld);
    expect(serialized).not.toContain('</script>');
    expect(serialized).toContain('"@type":"Course"');
    expect(serialized).toContain('"price":149');
  });

  it('generates valid XML sitemap and crawler-safe robots.txt per tenant', () => {
    const xml = buildTenantSitemapXml({
      baseUrl: 'https://learn.acme.com',
      courses: [
        {
          _id: 'c1',
          slug: 'leadership-101',
          title: 'Leadership 101',
          description: 'Desc',
          category: 'Business',
          tags: [],
          level: 'beginner',
          language: 'en',
          access_type: 'free',
          price: 0,
          currency: 'USD',
          total_enrollments: 10,
          total_lessons: 4,
        },
      ],
    });

    expect(xml).toContain('<loc>https://learn.acme.com</loc>');
    expect(xml).toContain('<loc>https://learn.acme.com/courses</loc>');
    expect(xml).toContain(
      '<loc>https://learn.acme.com/courses/leadership-101</loc>',
    );

    const robots = buildTenantRobotsTxt('https://learn.acme.com');
    expect(robots).toContain('Disallow: /studio');
    expect(robots).toContain('Disallow: /my-learning');
    expect(robots).toContain('Sitemap: https://learn.acme.com/sitemap.xml');
  });
});
