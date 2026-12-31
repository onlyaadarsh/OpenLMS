import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { SiteShellProvider } from '@/components/BillingProvider';
import { buildThemeCss, themeConfig } from '../../theme.config';
import './globals.css';
import Script from "next/script";

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const SITE_URL = themeConfig.brand.websiteUrl.replace(/\/$/, '');
const DEFAULT_TITLE = `${themeConfig.brand.name} — Sell Courses Online & Coaching Platform (0% Fee)`;
const DEFAULT_DESCRIPTION =
  'Online course platform for teachers, coaching institutes & creators. Launch your branded academy, sell courses online with UPI, Razorpay & Stripe at 0% commission. Start free.';

export const viewport: Viewport = {
  themeColor: themeConfig.colors.surface.dark,
  colorScheme: 'light',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${themeConfig.brand.name}`,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: themeConfig.brand.name,
  authors: [{ name: themeConfig.brand.companyName, url: themeConfig.brand.companyUrl }],
  creator: themeConfig.brand.companyName,
  publisher: themeConfig.brand.companyName,
  category: 'Education',
  keywords: [
    // Primary high-intent keywords
    'sell courses online India',
    'online coaching platform',
    'zero commission course platform',
    'online course platform for teachers',
    'create online academy',
    'coaching institute website builder',
    'white label LMS India',
    'best platform to sell courses online',
    // Payment & feature keywords
    'Razorpay course platform',
    'Cashfree course platform',
    'UPI course payment platform',
    'custom domain course website',
    'online course platform zero transaction fee',
    'AI doubt assistant for coaching',
    'online course certificates generator',
    // Audience & exam-prep keywords
    'platform for coaching institutes',
    'online teaching software India',
    'course platform for JEE NEET UPSC tutors',
    'cohort based course platform India',
    'affordable LMS for Indian creators',
    // Competitor / switching intent keywords
    'Graphy alternative India',
    'Classplus alternative',
    'Teachable alternative India',
    'Learnyst alternative',
    'Kajabi alternative India',
    'ClassRoot',
  ],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: SITE_URL,
    siteName: themeConfig.brand.name,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const themeCss = buildThemeCss();

  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <style
          id="openlms-landing-theme"
          dangerouslySetInnerHTML={{ __html: themeCss }}
        />
      </head>
      <body className="bg-canvas font-sans text-ink-950 antialiased selection:bg-brand-100 selection:text-brand-900">
        <SiteShellProvider>{children}</SiteShellProvider>
        <Script
          src="https://useid.in/widget.js"
          data-client-id={process.env.NEXT_PUBLIC_USEID_CLIENT_ID}
          data-key={process.env.NEXT_PUBLIC_USEID_PUBLIC_KEY}
          strategy="afterInteractive"
        />
        <Analytics />
      </body>
    </html>
  );
}
