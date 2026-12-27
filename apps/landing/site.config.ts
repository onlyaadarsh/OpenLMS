/**
 * ============================================================================
 *  ClassRoot Landing Page — Single Source of Truth Content Config
 * ============================================================================
 *
 *  Edit this file to customize:
 *   - Top navigation links (`headerNav`)
 *   - Footer social links (`socialLinks` — set `enabled: false` to hide any)
 *   - Comparison table columns & rows (`comparison`)
 *   - Frequently Asked Questions (`faqs` — also powers Google FAQ rich results)
 */

export type SocialIconId = 'youtube' | 'instagram' | 'x' | 'linkedin' | 'mail';

export interface SocialLinkConfig {
  id: SocialIconId;
  label: string;
  href: string;
  enabled: boolean;
}

export interface NavLinkConfig {
  label: string;
  href: string;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface ComparisonRow {
  label: string;
  marketplace: string | boolean;
  customWebsite: string | boolean;
  classroot: string | boolean;
}

export const siteConfig = {
  /**
   * Keep this short and focused so the header stays compact and clean.
   */
  headerNav: [
    { label: 'Features', href: '/#features' },
    { label: 'How to Start', href: '/#how-it-works' },
    { label: 'Pricing', href: '/pricing' },
    { label: 'Contact', href: '/contact' },
  ] satisfies NavLinkConfig[],

  /**
   * Footer social links. Update the URLs or flip `enabled` to hide/show items.
   */
  socialLinks: [
    {
      id: 'youtube',
      label: 'YouTube',
      href: 'https://youtube.com/@classroot',
      enabled: true,
    },
    {
      id: 'instagram',
      label: 'Instagram',
      href: 'https://instagram.com/classroot.in',
      enabled: true,
    },
    {
      id: 'x',
      label: 'X (Twitter)',
      href: 'https://x.com/classroot_in',
      enabled: true,
    },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      href: 'https://linkedin.com/company/classroot',
      enabled: true,
    },
    {
      id: 'mail',
      label: 'Email',
      href: 'mailto:help@billionlogic.com',
      enabled: true,
    },
  ] satisfies SocialLinkConfig[],

  /**
   * Comparison table displayed in the Pricing section.
   * Add, remove, or edit rows as your plans evolve.
   */
  comparison: {
    columns: {
      feature: 'What matters',
      marketplace: 'Marketplaces',
      customWebsite: 'Custom Website',
      classroot: 'ClassRoot',
    },
    rows: [
      {
        label: 'Commission on course sales',
        marketplace: '10% – 30%',
        customWebsite: '0%',
        classroot: '0%',
      },
      {
        label: 'Time to go live',
        marketplace: 'Days',
        customWebsite: 'Months',
        classroot: 'Minutes',
      },
      {
        label: 'Your own brand & custom domain',
        marketplace: false,
        customWebsite: true,
        classroot: true,
      },
      {
        label: 'Direct payouts to your bank',
        marketplace: false,
        customWebsite: true,
        classroot: true,
      },
      {
        label: '24×7 AI Doubt Assistant included',
        marketplace: false,
        customWebsite: false,
        classroot: true,
      },
      {
        label: 'Automatic updates & security',
        marketplace: true,
        customWebsite: false,
        classroot: true,
      },
    ] satisfies ComparisonRow[],
  },

  /**
   * Frequently Asked Questions — rendered on the landing page AND automatically
   * synced to Google FAQPage JSON-LD structured data for SEO.
   */
  faqs: [
    {
      q: 'Who is ClassRoot built for?',
      a: 'ClassRoot is built for independent teachers, coaching institutes, exam-prep mentors, tutors, and course creators who want their own branded online academy without sharing student fees with a marketplace.',
    },
    {
      q: 'Do you really charge 0% commission on course sales?',
      a: 'Yes. You connect your own payment account — Razorpay, Cashfree, Stripe, or PayPal — so every student fee goes directly into your bank account. You only pay standard payment gateway fees, never a commission cut to ClassRoot.',
    },
    {
      q: 'Do I need any technical or coding skills to start?',
      a: 'Not at all. Pick your academy name, choose your brand colors, upload your recorded videos or unlisted YouTube lessons, set your course price, and share your link. Your academy is ready to accept students in minutes.',
    },
    {
      q: 'Is there a free plan to try ClassRoot?',
      a: 'Yes. You can start free at ₹0 forever with 1 academy, 1 published course, and starter student capacity — no credit card required. Upgrade only when your batches and student count grow.',
    },
    {
      q: 'Can I use my own domain name and branding?',
      a: 'Yes. Every academy starts with an instant yourname.classroot.in link, and paid plans let you connect your own website domain (like learn.youracademy.com) with automatic security certificates so students only see your brand.',
    },
    {
      q: 'How do students watch my recorded classes?',
      a: 'Upload your videos once and ClassRoot delivers smooth HD playback that adjusts automatically to each student’s internet speed — or paste unlisted YouTube links to keep hosting costs low.',
    },
    {
      q: 'How does the 24×7 AI Doubt Assistant help my students?',
      a: 'While watching a lesson, students can ask questions and receive instant, accurate answers drawn directly from your course material — helping them stay unstuck between live sessions while reducing repetitive doubts for you.',
    },
    {
      q: 'Can I issue certificates when students finish a course?',
      a: 'Yes. ClassRoot automatically generates branded completion certificates with a unique verification link when learners complete your required lessons and quizzes.',
    },
  ] satisfies FaqItem[],
} as const;
