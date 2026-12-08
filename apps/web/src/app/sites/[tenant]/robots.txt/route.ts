import { NextRequest, NextResponse } from 'next/server';
import {
  buildTenantRobotsTxt,
  resolveTenantBaseUrl,
} from '@/lib/server/seo';
import { fetchResolvedTenant } from '@/lib/server/tenant-api';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ tenant: string }> },
) {
  const { tenant: tenantParam } = await context.params;
  const basePath = req.headers.get('x-openlms-base-path') || '';
  const tenant = await fetchResolvedTenant(tenantParam);

  const baseUrl = resolveTenantBaseUrl({
    requestHeaders: req.headers,
    tenantHost: tenant?.host,
    basePath,
  });

  const body = buildTenantRobotsTxt(baseUrl);
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
