import { z } from 'zod';

export enum ThemeModePolicy {
  LIGHT_ONLY = 'light_only',
  DARK_ONLY = 'dark_only',
  USER_TOGGLE = 'user_toggle',
}

export enum DefaultColorMode {
  LIGHT = 'light',
  DARK = 'dark',
  SYSTEM = 'system',
}

export enum ThemeStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  ARCHIVED = 'archived',
}

export enum FontScale {
  COMPACT = 'compact',
  DEFAULT = 'default',
  COMFORTABLE = 'comfortable',
}

export enum DensityScale {
  COMPACT = 'compact',
  COMFORTABLE = 'comfortable',
  SPACIOUS = 'spacious',
}

export enum ButtonVariant {
  ROUNDED = 'rounded',
  PILL = 'pill',
  SHARP = 'sharp',
}

export enum CardVariant {
  ELEVATED = 'elevated',
  BORDERED = 'bordered',
  FLAT = 'flat',
}

export enum HeaderVariant {
  MINIMAL = 'minimal',
  CLASSIC = 'classic',
  CENTERED = 'centered',
}

export const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const HSL_TRIPLET_REGEX = /^\d{1,3}(?:\.\d+)?\s+\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%$/;

export const ColorValueSchema = z
  .string()
  .trim()
  .refine(
    (val) => HEX_COLOR_REGEX.test(val) || HSL_TRIPLET_REGEX.test(val),
    'Color must be a #RGB/#RRGGBB hex value or an HSL triplet like "221 83% 53%"',
  );

export const ColorTokenSetSchema = z.object({
  background: ColorValueSchema,
  foreground: ColorValueSchema,
  card: ColorValueSchema,
  cardForeground: ColorValueSchema,
  popover: ColorValueSchema,
  popoverForeground: ColorValueSchema,
  primary: ColorValueSchema,
  primaryForeground: ColorValueSchema,
  secondary: ColorValueSchema,
  secondaryForeground: ColorValueSchema,
  muted: ColorValueSchema,
  mutedForeground: ColorValueSchema,
  accent: ColorValueSchema,
  accentForeground: ColorValueSchema,
  destructive: ColorValueSchema,
  destructiveForeground: ColorValueSchema,
  border: ColorValueSchema,
  input: ColorValueSchema,
  ring: ColorValueSchema,
});

export const TypographyConfigSchema = z.object({
  headingFont: z.string().trim().min(1).max(60),
  bodyFont: z.string().trim().min(1).max(60),
  scale: z.enum(FontScale).default(FontScale.DEFAULT),
});

export const ShapeConfigSchema = z.object({
  radius: z
    .string()
    .trim()
    .regex(/^(?:0|0px|\d+(?:\.\d+)?(?:rem|px))$/, 'Radius must be 0 or a rem/px value')
    .default('0.5rem'),
  density: z.enum(DensityScale).default(DensityScale.COMFORTABLE),
});

export const ComponentVariantsSchema = z.object({
  buttonVariant: z.enum(ButtonVariant).default(ButtonVariant.ROUNDED),
  cardVariant: z.enum(CardVariant).default(CardVariant.BORDERED),
  headerVariant: z.enum(HeaderVariant).default(HeaderVariant.CLASSIC),
});

export const NavLinkSchema = z.object({
  label: z.string().trim().min(1).max(40),
  href: z.string().trim().min(1).max(200),
  external: z.boolean().default(false),
});

export const NavigationConfigSchema = z.object({
  logoPlacement: z.enum(['left', 'center']).default('left'),
  headerLinks: z.array(NavLinkSchema).max(8).default([]),
  ctaLabel: z.string().trim().max(40).optional(),
  ctaHref: z.string().trim().max(200).optional(),
  announcementBanner: z
    .object({
      enabled: z.boolean().default(false),
      text: z.string().trim().max(160).default(''),
      href: z.string().trim().max(200).optional(),
    })
    .optional(),
  footerText: z.string().trim().max(240).optional(),
  footerLinks: z.array(NavLinkSchema).max(12).default([]),
});

export const LandingBlockBaseSchema = z.object({
  id: z.string().trim().min(1).max(64),
  visible: z.boolean().default(true),
  backgroundStyle: z.enum(['surface', 'muted', 'primary-tint']).default('surface'),
});

export const LandingBlockSchema = z.discriminatedUnion('type', [
  LandingBlockBaseSchema.extend({
    type: z.literal('hero'),
    variant: z.enum(['centered', 'split-media']).default('centered'),
    headline: z.string().trim().min(1).max(160),
    subheadline: z.string().trim().max(320).default(''),
    primaryCtaLabel: z.string().trim().max(40).default('Explore Courses'),
    primaryCtaHref: z.string().trim().max(200).default('/courses'),
    secondaryCtaLabel: z.string().trim().max(40).optional(),
    secondaryCtaHref: z.string().trim().max(200).optional(),
    mediaUrl: z.string().trim().max(500).optional(),
  }),
  LandingBlockBaseSchema.extend({
    type: z.literal('category_grid'),
    title: z.string().trim().max(120).default('Browse Categories'),
    categories: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  }),
  LandingBlockBaseSchema.extend({
    type: z.literal('featured_courses'),
    title: z.string().trim().max(120).default('Featured Courses'),
    limit: z.number().int().min(1).max(12).default(6),
  }),
  LandingBlockBaseSchema.extend({
    type: z.literal('value_props'),
    title: z.string().trim().max(120).default('Why Learn With Us'),
    items: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(80),
          description: z.string().trim().max(240),
        }),
      )
      .max(6)
      .default([]),
  }),
  LandingBlockBaseSchema.extend({
    type: z.literal('testimonials'),
    title: z.string().trim().max(120).default('Learner Stories'),
    items: z
      .array(
        z.object({
          quote: z.string().trim().min(1).max(400),
          author: z.string().trim().min(1).max(80),
          role: z.string().trim().max(80).optional(),
        }),
      )
      .max(9)
      .default([]),
  }),
  LandingBlockBaseSchema.extend({
    type: z.literal('faq'),
    title: z.string().trim().max(120).default('Frequently Asked Questions'),
    items: z
      .array(
        z.object({
          question: z.string().trim().min(1).max(160),
          answer: z.string().trim().min(1).max(600),
        }),
      )
      .max(12)
      .default([]),
  }),
  LandingBlockBaseSchema.extend({
    type: z.literal('cta_banner'),
    headline: z.string().trim().min(1).max(140),
    description: z.string().trim().max(260).optional(),
    ctaLabel: z.string().trim().min(1).max(40),
    ctaHref: z.string().trim().min(1).max(200),
  }),
  LandingBlockBaseSchema.extend({
    type: z.literal('custom_rich_text'),
    title: z.string().trim().max(120).optional(),
    markdown: z.string().max(8000).default(''),
  }),
]);

export const CatalogConfigSchema = z.object({
  defaultLayout: z.enum(['grid', 'list']).default('grid'),
  showPrice: z.boolean().default(true),
  showDuration: z.boolean().default(true),
  showInstructor: z.boolean().default(true),
  showEnrollmentCount: z.boolean().default(true),
  showTags: z.boolean().default(true),
});

export const PlayerConfigSchema = z.object({
  sidebarPosition: z.enum(['left', 'right']).default('left'),
  layoutMode: z.enum(['focus', 'classic']).default('classic'),
  progressStyle: z.enum(['bar', 'ring', 'steps']).default('bar'),
  enabledTabs: z
    .array(z.enum(['overview', 'resources', 'qna', 'notes', 'ai_tutor']))
    .default(['overview', 'resources', 'qna', 'notes']),
});

export const BrandingSchema = z.object({
  brandName: z.string().trim().min(1).max(80),
  tagline: z.string().trim().max(160).optional(),
  logoLightUrl: z.string().trim().max(500).optional(),
  logoDarkUrl: z.string().trim().max(500).optional(),
  faviconUrl: z.string().trim().max(500).optional(),
});

export const CertificateTemplateSchema = z.object({
  orientation: z.enum(['landscape', 'portrait']).default('landscape'),
  title: z.string().trim().max(120).default('Certificate of Completion'),
  subtitle: z.string().trim().max(160).default('This is to certify that'),
  accentColor: ColorValueSchema.optional(),
  signatoryName: z.string().trim().max(80).optional(),
  signatoryTitle: z.string().trim().max(80).optional(),
  signatureUrl: z.string().trim().max(500).optional(),
  showQrVerification: z.boolean().default(true),
});

export const EmailThemeConfigSchema = z.object({
  replyToEmail: z.string().email().optional(),
  headerBackgroundColor: ColorValueSchema.optional(),
  footerText: z.string().trim().max(300).optional(),
});

export const ThemeConfigSchema = z.object({
  id: z.string().optional(),
  tenantId: z.string().optional(),
  presetId: z.string().trim().max(60).optional(),
  version: z.number().int().positive().default(1),
  status: z.enum(ThemeStatus).default(ThemeStatus.DRAFT),
  branding: BrandingSchema,
  modePolicy: z.enum(ThemeModePolicy).default(ThemeModePolicy.USER_TOGGLE),
  defaultMode: z.enum(DefaultColorMode).default(DefaultColorMode.LIGHT),
  colors: z.object({
    light: ColorTokenSetSchema,
    dark: ColorTokenSetSchema,
  }),
  typography: TypographyConfigSchema,
  shape: ShapeConfigSchema,
  components: ComponentVariantsSchema,
  navigation: NavigationConfigSchema,
  pages: z.object({
    home: z.array(LandingBlockSchema).default([]),
    catalog: CatalogConfigSchema,
    player: PlayerConfigSchema,
  }),
  copy: z.record(z.string(), z.record(z.string(), z.string())).default({}),
  emailTheme: EmailThemeConfigSchema.optional(),
  certificateTemplate: CertificateTemplateSchema.optional(),
});

export type ColorTokenSet = z.infer<typeof ColorTokenSetSchema>;
export type TypographyConfig = z.infer<typeof TypographyConfigSchema>;
export type ShapeConfig = z.infer<typeof ShapeConfigSchema>;
export type ComponentVariants = z.infer<typeof ComponentVariantsSchema>;
export type NavigationConfig = z.infer<typeof NavigationConfigSchema>;
export type LandingBlock = z.infer<typeof LandingBlockSchema>;
export type CatalogConfig = z.infer<typeof CatalogConfigSchema>;
export type PlayerConfig = z.infer<typeof PlayerConfigSchema>;
export type BrandingConfig = z.infer<typeof BrandingSchema>;
export type CertificateTemplateConfig = z.infer<typeof CertificateTemplateSchema>;
export type EmailThemeConfig = z.infer<typeof EmailThemeConfigSchema>;
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>;

export interface ContrastCheckIssue {
  mode: 'light' | 'dark';
  pair: string;
  backgroundToken: keyof ColorTokenSet;
  foregroundToken: keyof ColorTokenSet;
  backgroundValue: string;
  foregroundValue: string;
  ratio: number;
  requiredRatio: number;
  passed: boolean;
}

export interface ContrastValidationResult {
  valid: boolean;
  issues: ContrastCheckIssue[];
}
