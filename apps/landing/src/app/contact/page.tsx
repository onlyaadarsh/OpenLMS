import type { Metadata } from 'next';
import { PolicyLayout } from '@/components/PolicyLayout';

export const metadata: Metadata = {
  title: 'Contact Us | ClassRoot',
  description: 'Contact BILLIONLOGIC LAB about ClassRoot products and support.',
};

export default function ContactPage() {
  return (
    <PolicyLayout title="Contact Us">
      <p>
        ClassRoot is a cloud learning platform operated by BILLIONLOGIC LAB.
        Contact us for product, billing, account, or technical support.
      </p>

      <section>
        <h2 className="text-lg font-bold text-slate-900">Email</h2>
        <ul className="mt-2 space-y-2">
          <li>
            General and business enquiries:{' '}
            <a
              className="font-medium text-indigo-600 hover:underline"
              href="mailto:contact@billionlogic.com"
            >
              contact@billionlogic.com
            </a>
          </li>
          <li>
            Product and technical support:{' '}
            <a
              className="font-medium text-indigo-600 hover:underline"
              href="mailto:help@billionlogic.com"
            >
              help@billionlogic.com
            </a>
          </li>
          <li>
            Other enquiries:{' '}
            <a
              className="font-medium text-indigo-600 hover:underline"
              href="mailto:info@billionlogic.com"
            >
              info@billionlogic.com
            </a>
          </li>
        </ul>
        <p className="mt-3">
          For payment-related questions, include your account email and
          transaction or order reference. Do not send passwords or full card
          details by email.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-bold text-slate-900">Business details</h2>
        <p className="mt-2">
          Business name: BILLIONLOGIC LAB
          <br />
          Legal Name: AADARSH KUMAR
          <br />
          Email Address: aadarshsingh121@gmail.com
          <br />
          Phone Number: +91 9631526557
          <br />
          Product: ClassRoot
          <br />
          Website:{' '}
          <a
            className="font-medium text-indigo-600 hover:underline"
            href="https://classroot.in"
          >
            classroot.in
          </a>
        </p>
      </section>
    </PolicyLayout>
  );
}