import type { Metadata } from 'next';
import { PolicyLayout } from '@/components/PolicyLayout';

export const metadata: Metadata = {
  title: 'Refunds & Cancellations',
  description: 'Refund and subscription cancellation policy for ClassRoot.',
  alternates: {
    canonical: '/refunds',
  },
};

export default function RefundsPage() {
  return (
    <PolicyLayout title="Refunds &amp; Cancellations">
      <p>
        This policy applies to ClassRoot subscriptions sold by BILLIONLOGIC LABS.
        Please review the plan and price shown at checkout before completing
        your purchase.
      </p>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Cancellation</h2>
        <p className="mt-2">
          You may request cancellation at any time by emailing{' '}
          <a className="text-brand-700 hover:underline" href="mailto:help@billionlogic.com">
            help@billionlogic.com
          </a>{' '}
          from your account email. Cancellation stops renewal for future
          billing periods. Unless we confirm otherwise, access to paid features
          continues until the end of the billing period already paid for.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Refunds</h2>
        <p className="mt-2">
          Subscription fees are generally non-refundable once a billing period
          has started, and we do not provide prorated refunds for unused time
          after cancellation. We will review requests involving duplicate
          charges, an incorrect amount charged, or a payment for which the
          purchased service was not made available. Refunds will also be
          provided where required by applicable law.
        </p>
        <p className="mt-2">
          To request a review, email{' '}
          <a className="text-brand-700 hover:underline" href="mailto:help@billionlogic.com">
            help@billionlogic.com
          </a>{' '}
          with your account email, payment date, amount, and transaction or order
          reference. Do not include full card details. If approved, the refund
          will be sent to the original payment method; the time for the credit
          to appear depends on your bank or payment provider.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-ink-950">Contact</h2>
        <p className="mt-2">
          For cancellation or refund questions, contact BILLIONLOGIC LABS at{' '}
          <a className="text-brand-700 hover:underline" href="mailto:help@billionlogic.com">
            help@billionlogic.com
          </a>
          .
        </p>
      </section>
    </PolicyLayout>
  );
}
