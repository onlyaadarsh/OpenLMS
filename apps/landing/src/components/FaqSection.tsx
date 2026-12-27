'use client';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Reveal } from '@/components/Reveal';
import { siteConfig } from '../../site.config';

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="scroll-mt-16 border-b border-line/70 bg-surface py-16 sm:py-24"
    >
      <div className="mx-auto max-w-5xl px-5 sm:px-6">
        <Reveal className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            Common Questions
          </span>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-950 sm:text-4xl">
            Frequently asked questions
          </h2>
          <p className="mt-3 text-sm text-ink-600 sm:text-base">
            Everything teachers and coaching owners ask before launching.
          </p>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-9 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-canvas">
            {siteConfig.faqs.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-ink-950 transition hover:bg-surface sm:px-6 sm:py-5 sm:text-base"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-ink-500 transition-transform duration-300 ${
                        isOpen ? 'rotate-180 text-brand-600' : ''
                      }`}
                    />
                  </button>
                  <div
                    className="faq-accordion-content bg-surface"
                    data-open={isOpen ? 'true' : 'false'}
                  >
                    <div className="faq-accordion-inner">
                      <div className="px-5 pb-5 pt-0.5 text-sm leading-relaxed text-ink-600 sm:px-6">
                        {item.a}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
