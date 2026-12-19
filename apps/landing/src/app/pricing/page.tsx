import { DedicatedPricingClient } from '@/components/DedicatedPricingClient';
import { fetchPublicPlatformPlans } from '@/lib/server-plans';

export const dynamic = 'force-dynamic';

export default async function PricingPage() {
  const initialPlans = await fetchPublicPlatformPlans();
  return <DedicatedPricingClient initialPlans={initialPlans} />;
}
