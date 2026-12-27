import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Check,
  GraduationCap,
  Palette,
  Rocket,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import { Reveal } from '@/components/Reveal';
import { themeConfig } from '../../theme.config';

const STEPS = [
  {
    step: '01',
    icon: Palette,
    title: 'Set up your branded academy',
    description:
      'Pick your academy name, upload your logo, and choose your colors. Get an instant web link — or connect your own custom domain.',
  },
  {
    step: '02',
    icon: Upload,
    title: 'Add classes, notes & pricing',
    description:
      'Upload recorded videos or paste unlisted YouTube links, attach PDF notes and quizzes, and connect your Razorpay, Cashfree, or Stripe account.',
  },
  {
    step: '03',
    icon: Rocket,
    title: 'Welcome students & grow',
    description:
      'Share your link on WhatsApp, YouTube, or Instagram. Students enroll in seconds, get 24×7 AI doubt help, and receive certificates automatically.',
  },
];

const AUDIENCES = [
  {
    icon: GraduationCap,
    title: 'Coaching Institutes',
    subtitle: 'JEE, NEET, UPSC, SSC, Banking & Board exam batches',
  },
  {
    icon: Users,
    title: 'Independent Teachers & Tutors',
    subtitle: 'School subjects, language classes & exam prep mentors',
  },
  {
    icon: BookOpen,
    title: 'Course Creators & Mentors',
    subtitle: 'Finance, design, fitness, music & career coaching',
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="relative scroll-mt-20 overflow-hidden bg-surface-dark py-16 text-white sm:py-24"
    >
      <div className="bg-dark-grid pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-72 w-[560px] -translate-x-1/2 rounded-full bg-brand-500/12 blur-3xl"
      />

      <div className="relative mx-auto max-w-5xl px-5 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-xs font-semibold text-brand-300">
            Simple Setup · Zero Tech Skills
          </span>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Go live in 3 simple steps.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-400 sm:text-base">
            No web designer or developer needed. Launch your online classroom
            today and start welcoming students right away.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {STEPS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <Reveal key={item.step} delay={idx * 90}>
                <div className="flex h-full flex-col rounded-2xl border border-line-dark bg-surface-dark-elevated p-6 transition hover:-translate-y-0.5 hover:border-brand-500/40">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/30">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="font-mono text-xs font-bold text-brand-400">
                      STEP {item.step}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-400">
                    {item.description}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </div>

        {/* Who it's built for strip */}
        <Reveal delay={120}>
        <div className="mt-10 rounded-3xl border border-line-dark bg-surface-dark-elevated/90 p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-400">
                Who {themeConfig.brand.name} Is Built For
              </p>
              <h3 className="mt-2 font-display text-xl font-bold text-white">
                Built for educators ready to grow their own brand.
              </h3>
              <ul className="mt-4 space-y-2 text-xs text-ink-300">
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-brand-400" />
                  Works on mobile &amp; desktop browsers
                </li>
                <li className="flex items-center gap-2">
                  <Wallet className="h-3.5 w-3.5 text-brand-400" />
                  0% commission on every enrollment
                </li>
              </ul>
            </div>

            <div className="grid flex-1 gap-3 sm:grid-cols-3">
              {AUDIENCES.map((aud) => {
                const Icon = aud.icon;
                return (
                  <div
                    key={aud.title}
                    className="rounded-2xl border border-white/10 bg-ink-950/70 p-4"
                  >
                    <Icon className="h-5 w-5 text-brand-400" />
                    <p className="mt-3 text-sm font-bold text-white">
                      {aud.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-400">
                      {aud.subtitle}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6">
            <p className="text-xs text-ink-400">
              Start free at ₹0 forever · No credit card required
            </p>
            <Link
              href="/pricing"
              className="cta-sheen inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-brand-400"
            >
              Create Your Free Academy <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
        </Reveal>
      </div>
    </section>
  );
}
