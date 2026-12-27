import { LandingAppClient } from '@/components/LandingAppClient';
import { fetchPublicPlatformPlans } from '@/lib/server-plans';
import { siteConfig } from '../../site.config';
import { themeConfig } from '../../theme.config';

export const dynamic = 'force-dynamic';

const SITE_URL = themeConfig.brand.websiteUrl.replace(/\/$/, '');

const SOCIAL_URLS = siteConfig.socialLinks
  .filter((s) => s.enabled && s.href.startsWith('http'))
  .map((s) => s.href);

const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: themeConfig.brand.companyName,
      url: themeConfig.brand.companyUrl,
      email: themeConfig.brand.helpEmail,
      logo: `${SITE_URL}/icon.svg`,
      sameAs: SOCIAL_URLS,
      contactPoint: [
        {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: themeConfig.brand.helpEmail,
          telephone: themeConfig.brand.phoneDisplay,
          areaServed: ['IN', 'US', 'GB', 'AE', 'SG'],
          availableLanguage: ['English', 'Hindi'],
        },
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: themeConfig.brand.name,
      description:
        'Online course platform for teachers, coaching institutes, and creators to sell courses online with 0% commission.',
      publisher: { '@id': `${SITE_URL}/#organization` },
      inLanguage: 'en-IN',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#software`,
      name: themeConfig.brand.name,
      alternateName: `${themeConfig.brand.name} LMS`,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      url: SITE_URL,
      image: `${SITE_URL}/opengraph-image`,
      description:
        'Branded online course platform for teachers, coaching institutes, and creators. Sell courses online with smooth HD video streaming, direct UPI, Razorpay, Cashfree, Stripe & PayPal payments at 0% commission, 24×7 AI doubt assistant, and automatic certificates.',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'INR',
        description: 'Free forever starter plan with 1 academy and 1 published course.',
      },
      featureList: [
        'Custom branded online coaching website and domain',
        '0% commission with direct Razorpay, Cashfree, Stripe, UPI & PayPal payouts',
        'Smooth HD recorded video streaming and unlisted YouTube support',
        '24×7 AI Doubt Assistant grounded in your own course lessons',
        'Automatic branded completion certificates with QR verification link',
        'Student progress tracking, quizzes, and discount coupons',
      ],
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
    {
      '@type': 'FAQPage',
      '@id': `${SITE_URL}/#faq`,
      mainEntity: siteConfig.faqs.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    },
  ],
};

export default async function ClassRootLandingPage() {
  const initialPlans = await fetchPublicPlatformPlans();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <LandingAppClient initialPlans={initialPlans} />
    </>
  );
}
