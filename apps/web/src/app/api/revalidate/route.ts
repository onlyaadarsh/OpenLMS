import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { canAccessStudio } from '@/lib/client/auth-session';
import { getInternalApiBaseUrl } from '@/lib/server/tenant-api';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    slug?: string;
    host?: string;
  };

  const tenantHeaders: Record<string, string> = {};
  const reqSlug = req.headers.get('x-tenant-slug') || body.slug;
  const reqHost = req.headers.get('x-tenant-host') || body.host;
  if (reqSlug) tenantHeaders['x-tenant-slug'] = reqSlug;
  if (reqHost) tenantHeaders['x-tenant-host'] = reqHost;

  const cookieHeader = req.headers.get('cookie') || '';
  const authRes = await fetch(`${getInternalApiBaseUrl()}/api/v1/auth/me`, {
    headers: {
      ...tenantHeaders,
      cookie: cookieHeader,
    },
    cache: 'no-store',
  }).catch(() => null);

  if (!authRes || !authRes.ok) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }

  const data = await authRes.json().catch(() => null);
  if (!canAccessStudio(data?.actor)) {
    return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
  }

  const identifiers = [body.slug, body.host]
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase());

  for (const id of identifiers) {
    revalidateTag(`tenant:${id}`);
    revalidateTag(`tenant-theme:${id}`);
    revalidateTag(`tenant-catalog:${id}`);
  }

  return NextResponse.json({ revalidated: true, identifiers });
}
