import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OpenLMS — Open-Source Customizable Learning Management System',
  description:
    'A modular, customizable open-source LMS built for every discipline — management, humanities, business, design, and technical courses alike.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
