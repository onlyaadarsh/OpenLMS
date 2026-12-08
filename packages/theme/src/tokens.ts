import {
  ButtonVariant,
  CardVariant,
  ColorTokenSet,
  DefaultColorMode,
  DensityScale,
  FontScale,
  HeaderVariant,
  ThemeConfig,
  ThemeModePolicy,
  ThemeStatus,
} from '@openlms/types';

export interface AllowedFontSpec {
  id: string;
  label: string;
  cssFamily: string;
  googleFontQuery: string;
  category: 'sans' | 'serif' | 'mono';
}

export const ALLOWED_FONTS: readonly AllowedFontSpec[] = [
  {
    id: 'Inter',
    label: 'Inter',
    cssFamily: '"Inter", ui-sans-serif, system-ui, sans-serif',
    googleFontQuery: 'Inter:wght@400;500;600;700',
    category: 'sans',
  },
  {
    id: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans',
    cssFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    googleFontQuery: 'Plus+Jakarta+Sans:wght@500;600;700;800',
    category: 'sans',
  },
  {
    id: 'DM Sans',
    label: 'DM Sans',
    cssFamily: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    googleFontQuery: 'DM+Sans:wght@400;500;700',
    category: 'sans',
  },
  {
    id: 'Outfit',
    label: 'Outfit',
    cssFamily: '"Outfit", ui-sans-serif, system-ui, sans-serif',
    googleFontQuery: 'Outfit:wght@500;600;700',
    category: 'sans',
  },
  {
    id: 'Source Sans 3',
    label: 'Source Sans 3',
    cssFamily: '"Source Sans 3", ui-sans-serif, system-ui, sans-serif',
    googleFontQuery: 'Source+Sans+3:wght@400;600;700',
    category: 'sans',
  },
  {
    id: 'Merriweather',
    label: 'Merriweather',
    cssFamily: '"Merriweather", Georgia, serif',
    googleFontQuery: 'Merriweather:wght@400;700',
    category: 'serif',
  },
  {
    id: 'Lora',
    label: 'Lora',
    cssFamily: '"Lora", Georgia, serif',
    googleFontQuery: 'Lora:wght@500;600;700',
    category: 'serif',
  },
  {
    id: 'Space Grotesk',
    label: 'Space Grotesk',
    cssFamily: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
    googleFontQuery: 'Space+Grotesk:wght@500;600;700',
    category: 'sans',
  },
  {
    id: 'JetBrains Mono',
    label: 'JetBrains Mono',
    cssFamily: '"JetBrains Mono", ui-monospace, monospace',
    googleFontQuery: 'JetBrains+Mono:wght@400;500;600',
    category: 'mono',
  },
] as const;

export const DEFAULT_LIGHT_COLORS: ColorTokenSet = {
  background: '0 0% 100%',
  foreground: '222 47% 11%',
  card: '0 0% 100%',
  cardForeground: '222 47% 11%',
  popover: '0 0% 100%',
  popoverForeground: '222 47% 11%',
  primary: '221 83% 48%',
  primaryForeground: '0 0% 100%',
  secondary: '210 40% 96%',
  secondaryForeground: '222 47% 11%',
  muted: '210 40% 96%',
  mutedForeground: '215 20% 38%',
  accent: '210 40% 94%',
  accentForeground: '222 47% 11%',
  destructive: '0 74% 42%',
  destructiveForeground: '0 0% 100%',
  border: '214 32% 88%',
  input: '214 32% 88%',
  ring: '221 83% 48%',
};

export const DEFAULT_DARK_COLORS: ColorTokenSet = {
  background: '222 47% 8%',
  foreground: '210 40% 98%',
  card: '222 47% 11%',
  cardForeground: '210 40% 98%',
  popover: '222 47% 11%',
  popoverForeground: '210 40% 98%',
  primary: '217 91% 65%',
  primaryForeground: '222 47% 11%',
  secondary: '217 33% 18%',
  secondaryForeground: '210 40% 98%',
  muted: '217 33% 18%',
  mutedForeground: '215 20% 72%',
  accent: '217 33% 20%',
  accentForeground: '210 40% 98%',
  destructive: '0 72% 44%',
  destructiveForeground: '0 0% 100%',
  border: '217 33% 22%',
  input: '217 33% 22%',
  ring: '217 91% 65%',
};

export type ThemePresetId =
  | 'default'
  | 'executive-coaching'
  | 'academic'
  | 'corporate-compliance'
  | 'creative-studio';

interface ThemePresetOverride {
  label: string;
  description: string;
  lightPrimary: string;
  lightPrimaryForeground: string;
  darkPrimary: string;
  darkPrimaryForeground: string;
  headingFont: string;
  bodyFont: string;
  radius: string;
  buttonVariant: ButtonVariant;
  cardVariant: CardVariant;
  copyOverrides?: Record<string, string>;
}

export const THEME_PRESETS: Record<ThemePresetId, ThemePresetOverride> = {
  default: {
    label: 'OpenLMS Classic',
    description: 'Clean, modern default suited to any learning domain.',
    lightPrimary: DEFAULT_LIGHT_COLORS.primary,
    lightPrimaryForeground: DEFAULT_LIGHT_COLORS.primaryForeground,
    darkPrimary: DEFAULT_DARK_COLORS.primary,
    darkPrimaryForeground: DEFAULT_DARK_COLORS.primaryForeground,
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    radius: '0.5rem',
    buttonVariant: ButtonVariant.ROUNDED,
    cardVariant: CardVariant.BORDERED,
  },
  'executive-coaching': {
    label: 'Executive Coaching',
    description: 'Editorial serif headings and warm gold/charcoal accents for leadership programs.',
    lightPrimary: '24 72% 38%',
    lightPrimaryForeground: '0 0% 100%',
    darkPrimary: '36 90% 62%',
    darkPrimaryForeground: '222 47% 11%',
    headingFont: 'Lora',
    bodyFont: 'Inter',
    radius: '0.375rem',
    buttonVariant: ButtonVariant.SHARP,
    cardVariant: CardVariant.ELEVATED,
    copyOverrides: {
      'course.singular': 'Program',
      'course.plural': 'Programs',
      'chapter.singular': 'Module',
      'chapter.plural': 'Modules',
      'cta.enroll': 'Apply / Join Cohort',
    },
  },
  academic: {
    label: 'Academic & University',
    description: 'Structured, scholarly palette for structured courses and certifications.',
    lightPrimary: '215 78% 36%',
    lightPrimaryForeground: '0 0% 100%',
    darkPrimary: '213 94% 68%',
    darkPrimaryForeground: '222 47% 11%',
    headingFont: 'Merriweather',
    bodyFont: 'Source Sans 3',
    radius: '0.375rem',
    buttonVariant: ButtonVariant.ROUNDED,
    cardVariant: CardVariant.BORDERED,
    copyOverrides: {
      'course.singular': 'Course',
      'course.plural': 'Courses',
      'lesson.singular': 'Lecture',
      'lesson.plural': 'Lectures',
    },
  },
  'corporate-compliance': {
    label: 'Corporate L&D',
    description: 'High-clarity interface for employee onboarding, SOPs, and compliance tracks.',
    lightPrimary: '166 72% 28%',
    lightPrimaryForeground: '0 0% 100%',
    darkPrimary: '166 64% 55%',
    darkPrimaryForeground: '222 47% 11%',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    radius: '0.5rem',
    buttonVariant: ButtonVariant.ROUNDED,
    cardVariant: CardVariant.BORDERED,
    copyOverrides: {
      'course.singular': 'Training Track',
      'course.plural': 'Training Tracks',
      'learner.singular': 'Team Member',
      'learner.plural': 'Team Members',
      'cta.enroll': 'Start Training',
    },
  },
  'creative-studio': {
    label: 'Creative Studio',
    description: 'Expressive geometric typography and soft pill controls for design and arts.',
    lightPrimary: '262 72% 48%',
    lightPrimaryForeground: '0 0% 100%',
    darkPrimary: '263 85% 74%',
    darkPrimaryForeground: '222 47% 11%',
    headingFont: 'Outfit',
    bodyFont: 'DM Sans',
    radius: '0.875rem',
    buttonVariant: ButtonVariant.PILL,
    cardVariant: CardVariant.ELEVATED,
    copyOverrides: {
      'course.singular': 'Workshop',
      'course.plural': 'Workshops',
      'cta.enroll': 'Join Workshop',
    },
  },
};

export function createDefaultThemeConfig(
  brandName: string,
  presetId: ThemePresetId = 'default',
): ThemeConfig {
  const preset = THEME_PRESETS[presetId] ?? THEME_PRESETS.default;

  return {
    presetId,
    version: 1,
    status: ThemeStatus.DRAFT,
    branding: {
      brandName,
      tagline: 'Learn without limits across any discipline.',
    },
    modePolicy: ThemeModePolicy.USER_TOGGLE,
    defaultMode: DefaultColorMode.LIGHT,
    colors: {
      light: {
        ...DEFAULT_LIGHT_COLORS,
        primary: preset.lightPrimary,
        primaryForeground: preset.lightPrimaryForeground,
        ring: preset.lightPrimary,
      },
      dark: {
        ...DEFAULT_DARK_COLORS,
        primary: preset.darkPrimary,
        primaryForeground: preset.darkPrimaryForeground,
        ring: preset.darkPrimary,
      },
    },
    typography: {
      headingFont: preset.headingFont,
      bodyFont: preset.bodyFont,
      scale: FontScale.DEFAULT,
    },
    shape: {
      radius: preset.radius,
      density: DensityScale.COMFORTABLE,
    },
    components: {
      buttonVariant: preset.buttonVariant,
      cardVariant: preset.cardVariant,
      headerVariant: HeaderVariant.CLASSIC,
    },
    navigation: {
      logoPlacement: 'left',
      headerLinks: [
        { label: 'Catalog', href: '/courses', external: false },
      ],
      ctaLabel: 'Sign In',
      ctaHref: '/login',
      footerText: `© ${new Date().getFullYear()} ${brandName}. Powered by OpenLMS.`,
      footerLinks: [],
    },
    pages: {
      home: [
        {
          id: 'hero-main',
          type: 'hero',
          visible: true,
          backgroundStyle: 'surface',
          variant: 'centered',
          headline: `Welcome to ${brandName}`,
          subheadline:
            'Explore practical, structured learning experiences designed to fit your goals.',
          primaryCtaLabel: 'Browse Catalog',
          primaryCtaHref: '/courses',
        },
        {
          id: 'featured-courses-main',
          type: 'featured_courses',
          visible: true,
          backgroundStyle: 'muted',
          title: 'Featured Learning',
          limit: 6,
        },
      ],
      catalog: {
        defaultLayout: 'grid',
        showPrice: true,
        showDuration: true,
        showInstructor: true,
        showEnrollmentCount: true,
        showTags: true,
      },
      player: {
        sidebarPosition: 'left',
        layoutMode: 'classic',
        progressStyle: 'bar',
        enabledTabs: ['overview', 'resources', 'qna', 'notes'],
      },
    },
    copy: preset.copyOverrides ? { en: preset.copyOverrides } : {},
  };
}
