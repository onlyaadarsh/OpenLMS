import type { Metadata } from 'next';
import { DedicatedPricingClient } from '@/components/DedicatedPricingClient';
import { fetchPublicPlatformPlans } from '@/lib/server-plans';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pricing & Plans — 0% Commission Online Academy',
  description:
    'Start free at ₹0 forever or scale your coaching institute with custom domains, smooth HD video hosting, and 0% commission on every course sale.',
  alternates: {
    canonical: '/pricing',
  },
  openGraph: {
    title: 'ClassRoot Pricing & Plans — 0% Commission Online Academy',
    description:
      'Simple, transparent plans for teachers, coaching institutes, and creators. Keep 100% of your course fees.',
    url: '/pricing',
  },
};

export default async function PricingPage() {
  const initialPlans = await fetchPublicPlatformPlans();
  return <DedicatedPricingClient initialPlans={initialPlans} />;
}
