'use client';

import React from 'react';
import Link from 'next/link';
import type { LandingBlock } from '@openlms/types';
import { CheckCircle2, Sparkles } from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CourseCard } from '@/components/courses/CourseCard';
import {
  useTenantContext,
  useTenantCopy,
} from '@/components/tenant/TenantContext';
import { withBasePath } from '@/lib/client/tenant-client';
import type { PublicCourseItem } from '@/lib/server/tenant-api';
import { cn } from '@/lib/utils';

const BG_STYLE_MAP: Record<LandingBlock['backgroundStyle'], string> = {
  surface: 'bg-background',
  muted: 'bg-muted/40',
  'primary-tint': 'bg-primary/5',
};

export function BlockRenderer({
  blocks,
  featuredCourses,
}: {
  blocks: LandingBlock[];
  featuredCourses: PublicCourseItem[];
}) {
  const { theme, basePath } = useTenantContext();
  const { t } = useTenantCopy();
  const { buttonVariant, cardVariant } = theme.components;

  const visibleBlocks = blocks.filter((b) => b.visible !== false);

  return (
    <div>
      {visibleBlocks.map((block) => {
        const sectionBg = BG_STYLE_MAP[block.backgroundStyle] || 'bg-background';

        switch (block.type) {
          case 'hero': {
            const split = block.variant === 'split-media' && block.mediaUrl;
            return (
              <section
                key={block.id}
                className={cn(
                  'relative overflow-hidden border-b border-border/60 py-16 sm:py-24',
                  sectionBg,
                )}
              >
                <div
                  className={cn(
                    'mx-auto max-w-6xl px-6',
                    split
                      ? 'grid items-center gap-12 md:grid-cols-2'
                      : 'mx-auto max-w-3xl text-center',
                  )}
                >
                  <div className="space-y-6">
                    {theme.branding.brandName ? (
                      <div
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border border-border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm',
                          !split && 'mx-auto',
                        )}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        <span>{theme.branding.brandName}</span>
                      </div>
                    ) : null}
                    <h1 className="font-heading text-4xl font-bold leading-[1.1] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                      {block.headline}
                    </h1>
                    {block.subheadline ? (
                      <p className="text-lg leading-relaxed text-muted-foreground">
                        {block.subheadline}
                      </p>
                    ) : null}
                    <div
                      className={cn(
                        'flex flex-wrap gap-3 pt-2',
                        !split && 'justify-center',
                      )}
                    >
                      <Button asChild size="lg" shape={buttonVariant}>
                        <Link
                          href={withBasePath(basePath, block.primaryCtaHref)}
                        >
                          {block.primaryCtaLabel}
                        </Link>
                      </Button>
                      {block.secondaryCtaLabel && block.secondaryCtaHref ? (
                        <Button
                          asChild
                          variant="outline"
                          size="lg"
                          shape={buttonVariant}
                        >
                          <Link
                            href={withBasePath(basePath, block.secondaryCtaHref)}
                          >
                            {block.secondaryCtaLabel}
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {split ? (
                    <div className="overflow-hidden rounded-2xl border border-border bg-muted shadow-xl">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={block.mediaUrl}
                        alt={block.headline}
                        className="aspect-[4/3] w-full object-cover"
                      />
                    </div>
                  ) : null}
                </div>
              </section>
            );
          }

          case 'category_grid':
            return (
              <section key={block.id} className={cn('py-14', sectionBg)}>
                <div className="mx-auto max-w-6xl px-6">
                  <h2 className="font-heading text-2xl font-bold text-foreground">
                    {block.title}
                  </h2>
                  <div className="mt-6 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                    {block.categories.map((cat) => (
                      <Link
                        key={cat}
                        href={withBasePath(
                          basePath,
                          `/courses?category=${encodeURIComponent(cat)}`,
                        )}
                        className="rounded-lg border border-border bg-card p-4 text-sm font-medium text-card-foreground transition-colors hover:border-primary hover:bg-accent"
                      >
                        {cat}
                      </Link>
                    ))}
                  </div>
                </div>
              </section>
            );

          case 'featured_courses': {
            const slice = featuredCourses.slice(0, block.limit || 6);
            return (
              <section key={block.id} className={cn('py-16', sectionBg)}>
                <div className="mx-auto max-w-6xl px-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <h2 className="font-heading text-2xl font-bold text-foreground">
                      {block.title}
                    </h2>
                    <Button asChild variant="outline" size="sm" shape={buttonVariant}>
                      <Link href={withBasePath(basePath, '/courses')}>
                        View all {t('course.plural', 'Courses')}
                      </Link>
                    </Button>
                  </div>

                  {slice.length === 0 ? (
                    <p className="mt-6 text-sm text-muted-foreground">
                      {t('catalog.empty', 'No courses are published yet.')}
                    </p>
                  ) : (
                    <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {slice.map((course) => (
                        <CourseCard key={course._id} course={course} />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          }

          case 'value_props':
            return (
              <section key={block.id} className={cn('py-16', sectionBg)}>
                <div className="mx-auto max-w-6xl px-6">
                  <h2 className="font-heading text-2xl font-bold text-foreground">
                    {block.title}
                  </h2>
                  <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {block.items.map((item) => (
                      <Card key={item.title} variant={cardVariant}>
                        <CardHeader>
                          <CheckCircle2 className="h-5 w-5 text-primary" />
                          <CardTitle className="mt-2 text-base">
                            {item.title}
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <p className="text-sm text-muted-foreground">
                            {item.description}
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              </section>
            );

          case 'testimonials':
            return (
              <section key={block.id} className={cn('py-16', sectionBg)}>
                <div className="mx-auto max-w-6xl px-6">
                  <h2 className="font-heading text-2xl font-bold text-foreground">
                    {block.title}
                  </h2>
                  <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {block.items.map((item, idx) => (
                      <Card key={`${item.author}-${idx}`} variant={cardVariant}>
                        <CardContent className="pt-6">
                          <p className="text-sm leading-relaxed text-foreground">
                            &ldquo;{item.quote}&rdquo;
                          </p>
                          <p className="mt-4 text-xs font-semibold text-foreground">
                            {item.author}
                          </p>
                          {item.role ? (
                            <p className="text-xs text-muted-foreground">
                              {item.role}
                            </p>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              </section>
            );

          case 'faq':
            return (
              <section key={block.id} className={cn('py-16', sectionBg)}>
                <div className="mx-auto max-w-3xl px-6">
                  <h2 className="font-heading text-2xl font-bold text-foreground">
                    {block.title}
                  </h2>
                  <Accordion type="single" collapsible className="mt-6">
                    {block.items.map((item, idx) => (
                      <AccordionItem key={item.question} value={`faq-${idx}`}>
                        <AccordionTrigger>{item.question}</AccordionTrigger>
                        <AccordionContent>{item.answer}</AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </div>
              </section>
            );

          case 'cta_banner':
            return (
              <section key={block.id} className={cn('py-16', sectionBg)}>
                <div className="mx-auto max-w-5xl px-6">
                  <div className="rounded-xl border border-border bg-card p-8 text-center sm:p-12">
                    <h2 className="font-heading text-2xl font-bold text-card-foreground sm:text-3xl">
                      {block.headline}
                    </h2>
                    {block.description ? (
                      <p className="mx-auto mt-3 max-w-2xl text-sm text-muted-foreground">
                        {block.description}
                      </p>
                    ) : null}
                    <div className="mt-6">
                      <Button asChild size="lg" shape={buttonVariant}>
                        <Link href={withBasePath(basePath, block.ctaHref)}>
                          {block.ctaLabel}
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </section>
            );

          case 'custom_rich_text':
            return (
              <section key={block.id} className={cn('py-12', sectionBg)}>
                <div className="mx-auto max-w-4xl space-y-4 px-6">
                  {block.title ? (
                    <h2 className="font-heading text-2xl font-bold text-foreground">
                      {block.title}
                    </h2>
                  ) : null}
                  <div className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                    {block.markdown}
                  </div>
                </div>
              </section>
            );

          default:
            return null;
        }
      })}
    </div>
  );
}
