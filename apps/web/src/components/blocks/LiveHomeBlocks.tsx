'use client';

import React from 'react';
import { BlockRenderer } from '@/components/blocks/BlockRenderer';
import { useTenantContext } from '@/components/tenant/TenantContext';
import type { PublicCourseItem } from '@/lib/server/tenant-api';

export function LiveHomeBlocks({
  featuredCourses,
}: {
  featuredCourses: PublicCourseItem[];
}) {
  const { theme } = useTenantContext();
  return (
    <BlockRenderer
      blocks={theme.pages.home ?? []}
      featuredCourses={featuredCourses}
    />
  );
}
