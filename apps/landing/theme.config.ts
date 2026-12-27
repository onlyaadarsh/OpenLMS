/**
 * ============================================================================
 *  OpenLMS / ClassRoot Landing Page — Single Source of Truth Theme Config
 * ============================================================================
 *
 *  Edit the hex values in `themeConfig` below to rebrand the entire landing
 *  site (buttons, gradients, hero glow, border beam, sliders, dark sections,
 *  pricing cards, policy pages, and metadata theme-color) in one place.
 *
 *  Tip: Keep color values as 6-digit hex codes (`#RRGGBB`) so RGB channel
 *  variables are derived automatically for Tailwind opacity utilities
 *  (e.g. `bg-brand/10`, `border-line/70`, `text-ink/80`).
 */

export const themeConfig = {
  brand: {
    name: 'ClassRoot',
    shortMark: 'CR',
    engineName: 'OpenLMS',
    companyName: 'BILLIONLOGIC LABS',
    companyUrl: 'https://billionlogic.com',
    tagline:
      'Launch your own branded online academy for coaching, courses, and cohorts — accept direct payments and keep 100% of your revenue.',
    githubUrl: 'https://github.com/onlyaadarsh/OpenLMS',
    cloneCommand: '',
    supportEmail: 'contact@billionlogic.com',
    helpEmail: 'help@billionlogic.com',
    phoneDisplay: '+91 9631526557',
    whatsappNumber: '919631526557',
    whatsappMessage:
      'Hi ClassRoot team, I would like to know more about launching my online academy.',
    websiteUrl: 'https://classroot.in',
  },

  colors: {
    /**
     * Primary brand accent scale (Default: Emerald — inspired by openlms.billionlogic.com)
     */
    primary: {
      50: '#ECFDF5',
      100: '#D0FAE5',
      200: '#A4F4CF',
      300: '#5EE9B5',
      400: '#34D399',
      500: '#10B981',
      600: '#059669',
      700: '#047857',
      800: '#065F46',
      900: '#064E3B',
      DEFAULT: '#10B981',
      hover: '#059669',
      foreground: '#FFFFFF',
    },

    /**
     * Secondary accent (Default: Sky — subtle highlight in hero mesh & animated border beam)
     */
    accent: {
      50: '#F0F9FF',
      200: '#BAE6FD',
      400: '#38BDF8',
      500: '#0EA5E9',
      600: '#0284C7',
      700: '#0369A1',
      DEFAULT: '#0EA5E9',
    },

    /**
     * Neutral ink & surface scale (Default: Zinc — crisp off-white & deep obsidian)
     */
    ink: {
      50: '#FAFAFA',
      100: '#F4F4F5',
      200: '#E4E4E7',
      300: '#D4D4D8',
      400: '#9F9FA9',
      500: '#71717B',
      600: '#52525C',
      700: '#3F3F46',
      800: '#27272A',
      900: '#18181B',
      950: '#09090B',
    },

    /**
     * Semantic surface roles
     */
    surface: {
      canvas: '#FAFAFA',
      card: '#FFFFFF',
      subtle: '#F4F4F5',
      dark: '#09090B',
      darkElevated: '#121215',
    },

    /**
     * Semantic border roles
     */
    border: {
      light: '#E4E4E7',
      strong: '#D4D4D8',
      dark: '#27272A',
    },

    /**
     * Semantic feedback colors
     */
    status: {
      success: '#10B981',
      warning: '#DD7400',
      warningSoft: '#FFFBEB',
      warningBorder: '#FEE685',
      danger: '#E11D48',
      dangerSoft: '#FFF1F2',
      dangerBorder: '#FECDD3',
    },

    /**
     * Decorative effect colors (mesh glow, grid hairlines, border beam)
     */
    effects: {
      heroGlowPrimary: '#10B981',
      heroGlowSecondary: '#0EA5E9',
      beamHighlight: '#34D399',
      beamTrail: '#0EA5E9',
      gridLight: '#09090B',
      gridDark: '#FFFFFF',
    },
  },
} as const;

export type ThemeConfig = typeof themeConfig;

/**
 * Converts a `#RGB` or `#RRGGBB` hex color into a space-separated RGB triplet
 * (`"16 185 129"`) so Tailwind opacity modifiers (`bg-brand/10`) work seamlessly.
 */
export function hexToRgbTriplet(hex: string): string {
  const cleaned = hex.trim().replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const num = Number.parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `${r} ${g} ${b}`;
}

/**
 * Generates the `:root` CSS custom properties string consumed by Tailwind
 * and `globals.css`. Injected in `src/app/layout.tsx`.
 */
export function buildThemeCss(): string {
  const { primary, accent, ink, surface, border, status, effects } =
    themeConfig.colors;

  const lines: string[] = [
    // Raw hex tokens
    `--color-brand: ${primary.DEFAULT};`,
    `--color-brand-hover: ${primary.hover};`,
    `--color-brand-soft: ${primary[50]};`,
    `--color-brand-border: ${primary[200]};`,
    `--color-brand-glow: ${effects.heroGlowPrimary};`,
    `--color-accent: ${accent.DEFAULT};`,
    `--color-accent-soft: ${accent[50]};`,
    `--color-beam-highlight: ${effects.beamHighlight};`,
    `--color-beam-trail: ${effects.beamTrail};`,
    `--color-canvas: ${surface.canvas};`,
    `--color-surface: ${surface.card};`,
    `--color-surface-dark: ${surface.dark};`,
    `--color-surface-dark-elevated: ${surface.darkElevated};`,
    `--color-border-light: ${border.light};`,
    `--color-border-dark: ${border.dark};`,
    `--color-ink-primary: ${ink[950]};`,
    `--color-ink-muted: ${ink[500]};`,

    // RGB triplets for Tailwind `<alpha-value>` utilities
    `--rgb-brand-50: ${hexToRgbTriplet(primary[50])};`,
    `--rgb-brand-100: ${hexToRgbTriplet(primary[100])};`,
    `--rgb-brand-200: ${hexToRgbTriplet(primary[200])};`,
    `--rgb-brand-300: ${hexToRgbTriplet(primary[300])};`,
    `--rgb-brand-400: ${hexToRgbTriplet(primary[400])};`,
    `--rgb-brand-500: ${hexToRgbTriplet(primary[500])};`,
    `--rgb-brand-600: ${hexToRgbTriplet(primary[600])};`,
    `--rgb-brand-700: ${hexToRgbTriplet(primary[700])};`,
    `--rgb-brand-800: ${hexToRgbTriplet(primary[800])};`,
    `--rgb-brand-900: ${hexToRgbTriplet(primary[900])};`,
    `--rgb-brand-default: ${hexToRgbTriplet(primary.DEFAULT)};`,
    `--rgb-brand-hover: ${hexToRgbTriplet(primary.hover)};`,
    `--rgb-brand-fg: ${hexToRgbTriplet(primary.foreground)};`,

    `--rgb-accent-50: ${hexToRgbTriplet(accent[50])};`,
    `--rgb-accent-200: ${hexToRgbTriplet(accent[200])};`,
    `--rgb-accent-400: ${hexToRgbTriplet(accent[400])};`,
    `--rgb-accent-500: ${hexToRgbTriplet(accent[500])};`,
    `--rgb-accent-600: ${hexToRgbTriplet(accent[600])};`,
    `--rgb-accent-700: ${hexToRgbTriplet(accent[700])};`,

    `--rgb-ink-50: ${hexToRgbTriplet(ink[50])};`,
    `--rgb-ink-100: ${hexToRgbTriplet(ink[100])};`,
    `--rgb-ink-200: ${hexToRgbTriplet(ink[200])};`,
    `--rgb-ink-300: ${hexToRgbTriplet(ink[300])};`,
    `--rgb-ink-400: ${hexToRgbTriplet(ink[400])};`,
    `--rgb-ink-500: ${hexToRgbTriplet(ink[500])};`,
    `--rgb-ink-600: ${hexToRgbTriplet(ink[600])};`,
    `--rgb-ink-700: ${hexToRgbTriplet(ink[700])};`,
    `--rgb-ink-800: ${hexToRgbTriplet(ink[800])};`,
    `--rgb-ink-900: ${hexToRgbTriplet(ink[900])};`,
    `--rgb-ink-950: ${hexToRgbTriplet(ink[950])};`,

    `--rgb-canvas: ${hexToRgbTriplet(surface.canvas)};`,
    `--rgb-surface: ${hexToRgbTriplet(surface.card)};`,
    `--rgb-surface-subtle: ${hexToRgbTriplet(surface.subtle)};`,
    `--rgb-surface-dark: ${hexToRgbTriplet(surface.dark)};`,
    `--rgb-surface-dark-elevated: ${hexToRgbTriplet(surface.darkElevated)};`,

    `--rgb-line: ${hexToRgbTriplet(border.light)};`,
    `--rgb-line-strong: ${hexToRgbTriplet(border.strong)};`,
    `--rgb-line-dark: ${hexToRgbTriplet(border.dark)};`,

    `--rgb-status-success: ${hexToRgbTriplet(status.success)};`,
    `--rgb-status-warning: ${hexToRgbTriplet(status.warning)};`,
    `--rgb-status-warning-soft: ${hexToRgbTriplet(status.warningSoft)};`,
    `--rgb-status-warning-border: ${hexToRgbTriplet(status.warningBorder)};`,
    `--rgb-status-danger: ${hexToRgbTriplet(status.danger)};`,
    `--rgb-status-danger-soft: ${hexToRgbTriplet(status.dangerSoft)};`,
    `--rgb-status-danger-border: ${hexToRgbTriplet(status.dangerBorder)};`,

    `--rgb-glow-primary: ${hexToRgbTriplet(effects.heroGlowPrimary)};`,
    `--rgb-glow-secondary: ${hexToRgbTriplet(effects.heroGlowSecondary)};`,
    `--rgb-grid-light: ${hexToRgbTriplet(effects.gridLight)};`,
    `--rgb-grid-dark: ${hexToRgbTriplet(effects.gridDark)};`,
  ];

  return `:root {\n  ${lines.join('\n  ')}\n}`;
}
