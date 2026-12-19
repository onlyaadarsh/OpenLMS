import React from 'react';
import { fetchPublicCatalog } from '@/lib/server/tenant-api';
import { LiveHomeBlocks } from '@/components/blocks/LiveHomeBlocks';

export default async function TenantHomePage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const catalog = await fetchPublicCatalog(tenant, { limit: 12 });

  return <LiveHomeBlocks featuredCourses={catalog.items} />;
}
