import Link from 'next/link';
import { Mail } from 'lucide-react';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import { siteConfig, type SocialIconId } from '../../site.config';
import { themeConfig } from '../../theme.config';

function SocialIcon({ id }: { id: SocialIconId }) {
  switch (id) {
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.9-6.4L6.3 22H3.2l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path d="M19 3A2 2 0 0 1 21 5v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14ZM8.3 10.3H5.7V18h2.6v-7.7ZM7 6.6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm11.3 6.9c0-2.3-1.2-3.4-2.9-3.4-1.3 0-1.9.7-2.2 1.2v-1H10.7V18h2.5v-4.2c0-1.1.2-2.1 1.5-2.1s1.1 1.2 1.1 2.2V18h2.5v-4.5Z" />
        </svg>
      );
    case 'mail':
    default:
      return <Mail className="h-4 w-4" aria-hidden="true" />;
  }
}

export function SiteFooter() {
  const activeSocials = siteConfig.socialLinks.filter((s) => s.enabled);

  return (
    <footer className="border-t border-line/80 bg-canvas py-12 sm:py-14">
      <div className="mx-auto max-w-5xl px-5 sm:px-6">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-6">
            <Link href="/" className="inline-flex items-center gap-2">
              <BrandLogoMark className="h-7 w-7 shrink-0" />
              <span className="font-display text-[15px] font-extrabold tracking-tight text-ink-950">
                {themeConfig.brand.name}
              </span>
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-600">
              {themeConfig.brand.tagline}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 md:col-span-6 sm:justify-items-end">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-900">
                Platform
              </h3>
              <ul className="mt-3 space-y-2.5 text-sm text-ink-600">
                <li>
                  <Link href="/#features" className="transition hover:text-ink-950">
                    Features
                  </Link>
                </li>
                <li>
                  <Link href="/#calculator" className="transition hover:text-ink-950">
                    Earnings Calculator
                  </Link>
                </li>
                <li>
                  <Link href="/pricing" className="transition hover:text-ink-950">
                    Pricing &amp; Plans
                  </Link>
                </li>
                <li>
                  <Link href="/#faq" className="transition hover:text-ink-950">
                    FAQ
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-900">
                Legal &amp; Support
              </h3>
              <ul className="mt-3 space-y-2.5 text-sm text-ink-600">
                <li>
                  <Link href="/contact" className="transition hover:text-ink-950">
                    Contact Us
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="transition hover:text-ink-950">
                    Terms &amp; Conditions
                  </Link>
                </li>
                <li>
                  <Link href="/refunds" className="transition hover:text-ink-950">
                    Refunds &amp; Cancellations
                  </Link>
                </li>
                <li>
                  <a
                    href={`mailto:${themeConfig.brand.supportEmail}`}
                    className="text-brand-700 hover:underline"
                  >
                    {themeConfig.brand.supportEmail}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-line/80 pt-6 sm:flex-row sm:items-center">
          <p className="text-xs text-ink-500">
            <span className="font-semibold text-ink-800">
              {themeConfig.brand.name}
            </span>{' '}
            © {new Date().getFullYear()}{' '}
            <a
              href={themeConfig.brand.companyUrl}
              target="_blank"
              rel="noopener"
              className="font-semibold text-ink-700 underline-offset-4 transition hover:text-brand-700 hover:underline"
            >
              {themeConfig.brand.companyName}
            </a>
            . All rights reserved.
          </p>

          {activeSocials.length > 0 ? (
            <div
              aria-label="Social links"
              className="flex flex-wrap items-center gap-2"
            >
              {activeSocials.map((social) => {
                const isMail = social.href.startsWith('mailto:');
                return (
                  <a
                    key={social.id}
                    href={social.href}
                    target={isMail ? undefined : '_blank'}
                    rel={isMail ? undefined : 'noreferrer'}
                    aria-label={social.label}
                    title={social.label}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink-500 transition hover:-translate-y-0.5 hover:border-brand-300 hover:text-brand-600"
                  >
                    <SocialIcon id={social.id} />
                  </a>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
