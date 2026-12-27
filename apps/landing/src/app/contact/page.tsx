import type { Metadata } from 'next';
import { ContactPageClient } from '@/components/ContactPageClient';

export const metadata: Metadata = {
  title: 'Contact Us — WhatsApp & Email Support',
  description:
    'Get in touch with the ClassRoot team by BILLIONLOGIC LABS via WhatsApp, email, or our contact form for academy setup, pricing, and support.',
  alternates: {
    canonical: '/contact',
  },
  openGraph: {
    title: 'Contact ClassRoot — WhatsApp & Email Support',
    description:
      'Chat on WhatsApp or send us a message about launching your online coaching academy.',
    url: '/contact',
  },
};

export default function ContactPage() {
  return <ContactPageClient />;
}
