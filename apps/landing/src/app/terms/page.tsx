import type { Metadata } from 'next';
import { PolicyLayout } from '@/components/PolicyLayout';

export const metadata: Metadata = {
  title: 'Terms & Conditions',
  description: 'Terms and conditions for using ClassRoot services.',
  alternates: {
    canonical: '/terms',
  },
};

export default function TermsPage() {
  return (
    <PolicyLayout title="Terms & Conditions">
      <p>
        These Terms &amp; Conditions apply to ClassRoot, a cloud learning
        management service operated by BILLIONLOGIC LABS (“we”, “us”, or “our”).
        By creating an account, purchasing a plan, or using ClassRoot, you agree
        to these terms.
      </p>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Our service</h2>
        <p className="mt-2">
          ClassRoot provides tools to create and manage online academies,
          courses, video content, learner access, and related features. Available
          features and usage limits depend on the plan selected and are described
          on our <a className="text-brand-700 hover:underline" href="/pricing">Products &amp; Pricing</a>{' '}
          page.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Accounts and acceptable use</h2>
        <p className="mt-2">
          You are responsible for keeping your account credentials secure and
          for activity under your account. You must provide accurate account
          information and use the service lawfully. Do not use ClassRoot to
          infringe others’ rights, distribute unlawful content, interfere with
          the service, or attempt unauthorized access.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Plans, pricing, and payment</h2>
        <p className="mt-2">
          Paid plans are subscriptions billed monthly. Prices are displayed in
          Indian Rupees (INR) on the pricing page and at checkout. The price and
          plan details shown at checkout before you pay apply to that purchase.
          Your subscription renews for the next billing period unless you
          cancel before renewal. Payment processing is handled by the payment
          provider presented at checkout.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Your content and our rights</h2>
        <p className="mt-2">
          You retain responsibility for and rights to the content you upload or
          publish. You confirm that you have the rights needed to use that
          content with the service. ClassRoot and its underlying software,
          branding, and service materials remain the property of their
          respective owners.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Availability and suspension</h2>
        <p className="mt-2">
          We work to keep ClassRoot available and secure, but uninterrupted
          access cannot be guaranteed. We may restrict or suspend access when
          reasonably necessary to protect the service, comply with law, address
          misuse, or resolve unpaid charges. We will make reasonable efforts to
          notify you when appropriate.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Cancellation and changes</h2>
        <p className="mt-2">
          You may request cancellation or account assistance by contacting{' '}
          <a className="text-brand-700 hover:underline" href="mailto:help@billionlogic.com">
            help@billionlogic.com
          </a>
          . Refund eligibility is described in our{' '}
          <a className="text-brand-700 hover:underline" href="/refunds">
            Refunds &amp; Cancellations Policy
          </a>
          . We may update these terms; material changes will be posted on this
          page.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Contact</h2>
        <p className="mt-2">
          Questions about these terms? Email{' '}
          <a className="text-brand-700 hover:underline" href="mailto:contact@billionlogic.com">
            contact@billionlogic.com
          </a>
          .
        </p>
      </section>
    </PolicyLayout>
  );
}
