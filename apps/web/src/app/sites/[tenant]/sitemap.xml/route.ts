import { NextRequest, NextResponse } from 'next/server';
import {
  buildTenantSitemapXml,
  resolveTenantBaseUrl,
} from '@/lib/server/seo';
import {
  fetchPublicCatalog,
  fetchResolvedTenant,
} from '@/lib/server/tenant-api';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ tenant: string }> },
) {
  const { tenant: tenantParam } = await context.params;
  const basePath = req.headers.get('x-openlms-base-path') || '';

  const [tenant, catalog] = await Promise.all([
    fetchResolvedTenant(tenantParam),
    fetchPublicCatalog(tenantParam, { limit: 100 }),
  ]);

  if (!tenant) {
    return new NextResponse('Tenant not found', { status: 404 });
  }

  const baseUrl = resolveTenantBaseUrl({
    requestHeaders: req.headers,
    tenantHost: tenant.host,
    basePath,
  });

  const xml = buildTenantSitemapXml({
    baseUrl,
    courses: catalog.items,
  });

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
