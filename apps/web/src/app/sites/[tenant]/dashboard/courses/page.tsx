'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { withBasePath } from '@/lib/client/tenant-client';

export default function LegacyDashboardCoursesRedirect() {
  const router = useRouter();
  const { basePath } = useTenantContext();

  useEffect(() => {
    router.replace(withBasePath(basePath, '/studio/courses'));
  }, [router, basePath]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <StudioPageSkeleton variant="table" />
    </div>
  );
}
