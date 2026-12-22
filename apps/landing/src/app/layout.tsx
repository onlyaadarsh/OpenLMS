import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ClassRoot — Launch Your White-Label Academy on Your Own Domain',
  description:
    'Managed multi-tenant academy platform powered by OpenLMS. Adaptive HLS video streaming, custom domains, cited AI study tutor, and instant checkout.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="bg-slate-50 font-sans text-slate-900 antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
