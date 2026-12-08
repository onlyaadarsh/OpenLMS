'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { withBasePath } from '@/lib/client/tenant-client';

export default function LegacyDashboardCoursesRedirect() {
  const router = useRouter();
  const { basePath } = useTenantContext();

  useEffect(() => {
    router.replace(withBasePath(basePath, '/studio/courses'));
  }, [router, basePath]);

  return null;
}
