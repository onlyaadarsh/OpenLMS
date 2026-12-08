'use client';

import React from 'react';
import type { LandingBlock, ThemeConfig } from '@openlms/types';
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

function createTemplateBlock(type: LandingBlock['type']): LandingBlock {
  const id = `${type}-${Date.now().toString(36)}`;
  switch (type) {
    case 'hero':
      return {
        id,
        type: 'hero',
        visible: true,
        backgroundStyle: 'surface',
        variant: 'centered',
        headline: 'Transform How Your Team Learns',
        subheadline: 'Structured programs built for real-world mastery.',
        primaryCtaLabel: 'Explore Catalog',
        primaryCtaHref: '/courses',
      };
    case 'category_grid':
      return {
        id,
        type: 'category_grid',
        visible: true,
        backgroundStyle: 'muted',
        title: 'Explore Disciplines',
        categories: ['Management', 'Finance', 'Design', 'Operations'],
      };
    case 'featured_courses':
      return {
        id,
        type: 'featured_courses',
        visible: true,
        backgroundStyle: 'surface',
        title: 'Featured Learning',
        limit: 6,
      };
    case 'value_props':
      return {
        id,
        type: 'value_props',
        visible: true,
        backgroundStyle: 'muted',
        title: 'Why Learn With Us',
        items: [
          {
            title: 'Practical Curriculum',
            description: 'Actionable templates, case studies, and guided modules.',
          },
          {
            title: 'Self-Paced & Flexible',
            description: 'Learn across desktop and mobile on your schedule.',
          },
          {
            title: 'Verified Credentials',
            description: 'Earn shareable completion certificates.',
          },
        ],
      };
    case 'testimonials':
      return {
        id,
        type: 'testimonials',
        visible: true,
        backgroundStyle: 'surface',
        title: 'What Learners Say',
        items: [
          {
            quote: 'The clearest, most practical leadership program our team completed.',
            author: 'Priya Nair',
            role: 'Operations Director',
          },
        ],
      };
    case 'faq':
      return {
        id,
        type: 'faq',
        visible: true,
        backgroundStyle: 'muted',
        title: 'Frequently Asked Questions',
        items: [
          {
            question: 'How long do I have access to course materials?',
            answer: 'Access continues for the full duration of your active enrollment.',
          },
        ],
      };
    case 'cta_banner':
      return {
        id,
        type: 'cta_banner',
        visible: true,
        backgroundStyle: 'primary-tint',
        headline: 'Ready to get started?',
        description: 'Browse our catalog or create your learner account today.',
        ctaLabel: 'Browse Catalog',
        ctaHref: '/courses',
      };
    case 'custom_rich_text':
      return {
        id,
        type: 'custom_rich_text',
        visible: true,
        backgroundStyle: 'surface',
        title: 'About Our Academy',
        markdown: 'Share your mission, methodology, or faculty background.',
      };
  }
}

export function LayoutBlocksEditor({
  theme,
  onChange,
}: {
  theme: ThemeConfig;
  onChange: (nextTheme: ThemeConfig) => void;
}) {
  const blocks = theme.pages.home;

  const setBlocks = (nextBlocks: LandingBlock[]) => {
    onChange({
      ...theme,
      pages: { ...theme.pages, home: nextBlocks },
    });
  };

  const updateBlock = (index: number, nextBlock: LandingBlock) => {
    const copy = [...blocks];
    copy[index] = nextBlock;
    setBlocks(copy);
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setBlocks(copy);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Landing Page Blocks
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['value_props', '+ Value Props'],
                ['category_grid', '+ Categories'],
                ['testimonials', '+ Testimonials'],
                ['faq', '+ FAQ'],
                ['cta_banner', '+ CTA Banner'],
                ['custom_rich_text', '+ Rich Text'],
              ] as Array<[LandingBlock['type'], string]>
            ).map(([type, label]) => (
              <Button
                key={type}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setBlocks([...blocks, createTemplateBlock(type)])}
              >
                <Plus className="h-3 w-3" /> {label.replace('+ ', '')}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {blocks.map((block, index) => (
            <div
              key={block.id}
              className="space-y-3 rounded-lg border border-border bg-background p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                  {index + 1}. {block.type.replace('_', ' ')}
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Toggle block visibility"
                    onClick={() =>
                      updateBlock(index, { ...block, visible: !block.visible })
                    }
                  >
                    {block.visible ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Move block up"
                    disabled={index === 0}
                    onClick={() => moveBlock(index, -1)}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Move block down"
                    disabled={index === blocks.length - 1}
                    onClick={() => moveBlock(index, 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Delete block"
                    onClick={() =>
                      setBlocks(blocks.filter((_, idx) => idx !== index))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              </div>

              {block.type === 'hero' ? (
                <div className="space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={block.headline}
                      onChange={(e) =>
                        updateBlock(index, { ...block, headline: e.target.value })
                      }
                      placeholder="Hero headline"
                      aria-label="Hero headline"
                    />
                    <select
                      value={block.variant}
                      onChange={(e) =>
                        updateBlock(index, {
                          ...block,
                          variant: e.target.value as 'centered' | 'split-media',
                        })
                      }
                      aria-label="Hero variant"
                      className="flex h-10 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="centered">Centered Hero</option>
                      <option value="split-media">Split With Image</option>
                    </select>
                  </div>
                  <Textarea
                    value={block.subheadline}
                    onChange={(e) =>
                      updateBlock(index, { ...block, subheadline: e.target.value })
                    }
                    placeholder="Hero subheadline"
                    aria-label="Hero subheadline"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={block.primaryCtaLabel}
                      onChange={(e) =>
                        updateBlock(index, {
                          ...block,
                          primaryCtaLabel: e.target.value,
                        })
                      }
                      placeholder="Primary CTA Label"
                    />
                    <Input
                      value={block.mediaUrl || ''}
                      onChange={(e) =>
                        updateBlock(index, {
                          ...block,
                          mediaUrl: e.target.value || undefined,
                        })
                      }
                      placeholder="Hero Media URL (optional)"
                    />
                  </div>
                </div>
              ) : null}

              {block.type === 'featured_courses' ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    value={block.title}
                    onChange={(e) =>
                      updateBlock(index, { ...block, title: e.target.value })
                    }
                    placeholder="Section title"
                  />
                  <Input
                    type="number"
                    min={1}
                    max={12}
                    value={block.limit}
                    onChange={(e) =>
                      updateBlock(index, {
                        ...block,
                        limit: Math.max(1, Math.min(12, Number(e.target.value) || 6)),
                      })
                    }
                  />
                </div>
              ) : null}

              {block.type === 'category_grid' ? (
                <div className="space-y-2">
                  <Input
                    value={block.title}
                    onChange={(e) =>
                      updateBlock(index, { ...block, title: e.target.value })
                    }
                    placeholder="Section title"
                  />
                  <Input
                    value={block.categories.join(', ')}
                    onChange={(e) =>
                      updateBlock(index, {
                        ...block,
                        categories: e.target.value
                          .split(',')
                          .map((c) => c.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Comma-separated categories"
                  />
                </div>
              ) : null}

              {block.type === 'cta_banner' ? (
                <div className="space-y-2">
                  <Input
                    value={block.headline}
                    onChange={(e) =>
                      updateBlock(index, { ...block, headline: e.target.value })
                    }
                    placeholder="Banner headline"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={block.ctaLabel}
                      onChange={(e) =>
                        updateBlock(index, { ...block, ctaLabel: e.target.value })
                      }
                      placeholder="Button label"
                    />
                    <Input
                      value={block.ctaHref}
                      onChange={(e) =>
                        updateBlock(index, { ...block, ctaHref: e.target.value })
                      }
                      placeholder="/courses"
                    />
                  </div>
                </div>
              ) : null}

              {block.type === 'custom_rich_text' ? (
                <div className="space-y-2">
                  <Input
                    value={block.title || ''}
                    onChange={(e) =>
                      updateBlock(index, { ...block, title: e.target.value })
                    }
                    placeholder="Section title"
                  />
                  <Textarea
                    value={block.markdown}
                    onChange={(e) =>
                      updateBlock(index, { ...block, markdown: e.target.value })
                    }
                    placeholder="Markdown content"
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-foreground">
          Navigation, Catalog &amp; Course Player
        </h3>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="announcement-text">Announcement Banner</Label>
            <Input
              id="announcement-text"
              value={theme.navigation.announcementBanner?.text || ''}
              onChange={(e) =>
                onChange({
                  ...theme,
                  navigation: {
                    ...theme.navigation,
                    announcementBanner: {
                      enabled: Boolean(e.target.value.trim()),
                      text: e.target.value,
                      href: theme.navigation.announcementBanner?.href,
                    },
                  },
                })
              }
              placeholder="e.g. Spring Cohort enrollment is open!"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="footer-text">Footer Copyright Text</Label>
            <Input
              id="footer-text"
              value={theme.navigation.footerText || ''}
              onChange={(e) =>
                onChange({
                  ...theme,
                  navigation: {
                    ...theme.navigation,
                    footerText: e.target.value,
                  },
                })
              }
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="catalog-layout">Catalog Layout</Label>
            <select
              id="catalog-layout"
              value={theme.pages.catalog.defaultLayout}
              onChange={(e) =>
                onChange({
                  ...theme,
                  pages: {
                    ...theme.pages,
                    catalog: {
                      ...theme.pages.catalog,
                      defaultLayout: e.target.value as 'grid' | 'list',
                    },
                  },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="grid">Grid View</option>
              <option value="list">List View</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="player-sidebar">Course Player Syllabus Position</Label>
            <select
              id="player-sidebar"
              value={theme.pages.player.sidebarPosition}
              onChange={(e) =>
                onChange({
                  ...theme,
                  pages: {
                    ...theme.pages,
                    player: {
                      ...theme.pages.player,
                      sidebarPosition: e.target.value as 'left' | 'right',
                    },
                  },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="left">Left Sidebar</option>
              <option value="right">Right Sidebar</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
