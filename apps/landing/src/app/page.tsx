import { LandingAppClient } from '@/components/LandingAppClient';
import { fetchPublicPlatformPlans } from '@/lib/server-plans';

export const dynamic = 'force-dynamic';

export default async function ClassRootLandingPage() {
  const initialPlans = await fetchPublicPlatformPlans();
  return <LandingAppClient initialPlans={initialPlans} />;
}
