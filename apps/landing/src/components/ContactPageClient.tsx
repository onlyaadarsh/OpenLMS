'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Mail,
  Phone,
  Send,
} from 'lucide-react';
import { Reveal } from '@/components/Reveal';
import { themeConfig } from '../../theme.config';

const TOPICS = [
  'General Enquiry',
  'Pricing & Plans',
  'Academy Setup Help',
  'Billing & Payments',
  'Technical Support',
];

function WhatsAppIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.52 2 2.04 6.48 2.04 12c0 1.77.46 3.5 1.34 5.02L2 22l5.12-1.34A9.96 9.96 0 0 0 12.04 22c5.52 0 10-4.48 10-10S17.56 2 12.04 2Zm5.82 14.12c-.24.68-1.42 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.19-1.18-1.57-1.18-2.99 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.74 1.22 1.59 1.98 1.09.97 2.02 1.27 2.3 1.42.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38Z" />
    </svg>
  );
}

export function ContactPageClient() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [topic, setTopic] = useState(TOPICS[0]);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const whatsappUrl = `https://wa.me/${themeConfig.brand.whatsappNumber}?text=${encodeURIComponent(
    themeConfig.brand.whatsappMessage,
  )}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          phone,
          topic,
          message,
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setError(
          data?.error ||
            `Could not send your message. Please email ${themeConfig.brand.helpEmail} or reach us on WhatsApp.`,
        );
        return;
      }

      setSubmitted(true);
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
      setTopic(TOPICS[0]);
    } catch {
      setError(
        `Network error while sending. Please message us on WhatsApp or email ${themeConfig.brand.helpEmail}.`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-5 py-12 sm:px-6 sm:py-16">
      <div className="hero-enter mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          Contact &amp; Support
        </span>
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-950 sm:text-4xl">
          We&apos;re here to help your academy grow.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-600 sm:text-base">
          Have a question about launching your coaching academy, plans, or
          payments? Message us instantly on WhatsApp or send us a note below.
        </p>
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-12">
        {/* Left: WhatsApp + Direct Details */}
        <div className="space-y-5 lg:col-span-5">
          {/* WhatsApp Direct CTA Card */}
          <Reveal>
            <div className="relative overflow-hidden rounded-2xl border border-line-dark bg-surface-dark p-6 text-white shadow-brand-glow">
              <div className="bg-dark-grid pointer-events-none absolute inset-0 opacity-60" />
              <div className="relative">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30">
                  <WhatsAppIcon className="h-6 w-6" />
                </div>
                <h2 className="mt-4 font-display text-xl font-bold text-white">
                  Chat directly on WhatsApp
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-400">
                  Fastest way to talk to our team about setup, pricing, or
                  moving your existing students.
                </p>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cta-sheen mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-5 py-3 text-sm font-semibold text-ink-950 transition hover:bg-brand-400"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  Start WhatsApp Chat
                  <ArrowRight className="h-4 w-4" />
                </a>
                <p className="mt-3 text-center font-mono text-xs text-ink-400">
                  {themeConfig.brand.phoneDisplay}
                </p>
              </div>
            </div>
          </Reveal>

          {/* Direct Email & Business Details */}
          <Reveal delay={80}>
            <div className="rounded-2xl border border-line bg-surface p-6 shadow-card-soft">
              <h2 className="font-display text-base font-bold text-ink-950">
                Direct contact
              </h2>

              <ul className="mt-4 space-y-3.5 text-sm">
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <Mail className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-500">
                      Support &amp; Enquiries
                    </p>
                    <a
                      href={`mailto:${themeConfig.brand.helpEmail}`}
                      className="font-semibold text-ink-900 transition hover:text-brand-700 hover:underline"
                    >
                      {themeConfig.brand.helpEmail}
                    </a>
                  </div>
                </li>

                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <Phone className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-ink-500">
                      Phone / WhatsApp
                    </p>
                    <a
                      href={`tel:${themeConfig.brand.phoneDisplay.replace(/\s+/g, '')}`}
                      className="font-semibold text-ink-900 transition hover:text-brand-700 hover:underline"
                    >
                      {themeConfig.brand.phoneDisplay}
                    </a>
                  </div>
                </li>

                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-ink-500">
                      Operated by
                    </p>
                    <a
                      href={themeConfig.brand.companyUrl}
                      target="_blank"
                      rel="noopener"
                      className="font-semibold text-ink-900 transition hover:text-brand-700 hover:underline"
                    >
                      {themeConfig.brand.companyName}
                    </a>
                  </div>
                </li>

                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <Globe className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-ink-500">Website</p>
                    <a
                      href={themeConfig.brand.websiteUrl}
                      className="font-semibold text-ink-900 transition hover:text-brand-700 hover:underline"
                    >
                      classroot.in
                    </a>
                  </div>
                </li>
              </ul>

              <div className="mt-5 flex items-center gap-2 rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-xs text-ink-600">
                <Clock className="h-4 w-4 shrink-0 text-brand-600" />
                <span>Typical reply time: within a few business hours</span>
              </div>
            </div>
          </Reveal>
        </div>

        {/* Right: Interactive Contact Form */}
        <Reveal delay={100} className="lg:col-span-7">
          <div className="h-full rounded-2xl border border-line bg-surface p-6 shadow-card-soft sm:p-8">
            {submitted ? (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-200">
                  <CheckCircle2 className="h-7 w-7" />
                </span>
                <h2 className="mt-5 font-display text-2xl font-bold text-ink-950">
                  Message sent!
                </h2>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-600">
                  Thank you for reaching out. Our team received your query and
                  will get back to you shortly.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="rounded-full border border-line-strong bg-surface px-5 py-2.5 text-sm font-semibold text-ink-900 transition hover:bg-ink-50"
                  >
                    Send Another Message
                  </button>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-5 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-brand-400"
                  >
                    <WhatsAppIcon className="h-4 w-4" />
                    Chat on WhatsApp
                  </a>
                </div>
              </div>
            ) : (
              <>
                <h2 className="font-display text-xl font-bold text-ink-950">
                  Send us a message
                </h2>
                <p className="mt-1 text-sm text-ink-600">
                  Tell us about your coaching institute or question — we&apos;ll
                  reply to your email.
                </p>

                <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                  {/* Honeypot field hidden from real users */}
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    className="hidden"
                    aria-hidden="true"
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="contact-name"
                        className="block text-xs font-semibold text-ink-700"
                      >
                        Full Name *
                      </label>
                      <input
                        id="contact-name"
                        required
                        minLength={2}
                        maxLength={120}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        className="mt-1.5 w-full rounded-xl border border-line-strong bg-canvas px-3.5 py-2.5 text-sm text-ink-950 outline-none transition placeholder:text-ink-400 focus:border-brand-500 focus:bg-surface focus:ring-2 focus:ring-brand-500/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="contact-email"
                        className="block text-xs font-semibold text-ink-700"
                      >
                        Email Address *
                      </label>
                      <input
                        id="contact-email"
                        required
                        type="email"
                        maxLength={180}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1.5 w-full rounded-xl border border-line-strong bg-canvas px-3.5 py-2.5 text-sm text-ink-950 outline-none transition placeholder:text-ink-400 focus:border-brand-500 focus:bg-surface focus:ring-2 focus:ring-brand-500/20"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="contact-phone"
                        className="block text-xs font-semibold text-ink-700"
                      >
                        Phone / WhatsApp{' '}
                        <span className="font-normal text-ink-400">(optional)</span>
                      </label>
                      <input
                        id="contact-phone"
                        type="tel"
                        maxLength={40}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="mt-1.5 w-full rounded-xl border border-line-strong bg-canvas px-3.5 py-2.5 text-sm text-ink-950 outline-none transition placeholder:text-ink-400 focus:border-brand-500 focus:bg-surface focus:ring-2 focus:ring-brand-500/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="contact-topic"
                        className="block text-xs font-semibold text-ink-700"
                      >
                        Topic
                      </label>
                      <select
                        id="contact-topic"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-line-strong bg-canvas px-3.5 py-2.5 text-sm text-ink-950 outline-none transition focus:border-brand-500 focus:bg-surface focus:ring-2 focus:ring-brand-500/20"
                      >
                        {TOPICS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="contact-message"
                      className="block text-xs font-semibold text-ink-700"
                    >
                      How can we help? *
                    </label>
                    <textarea
                      id="contact-message"
                      required
                      minLength={10}
                      maxLength={3000}
                      rows={5}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Share a quick note about your academy, course, or question..."
                      className="mt-1.5 w-full resize-none rounded-xl border border-line-strong bg-canvas px-3.5 py-2.5 text-sm text-ink-950 outline-none transition placeholder:text-ink-400 focus:border-brand-500 focus:bg-surface focus:ring-2 focus:ring-brand-500/20"
                    />
                  </div>

                  {error ? (
                    <div className="rounded-xl border border-status-danger-border bg-status-danger-soft px-4 py-3 text-xs text-status-danger">
                      {error}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="cta-sheen inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-ink-800 disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sending Message...
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        Send Message
                      </>
                    )}
                  </button>

                  <p className="text-center text-[11px] text-ink-500">
                    For payment questions, please include your account email and
                    order reference. Never send passwords or card numbers.
                  </p>
                </form>
              </>
            )}
          </div>
        </Reveal>
      </div>
    </main>
  );
}
