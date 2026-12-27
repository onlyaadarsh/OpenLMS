import type { Config } from 'tailwindcss';

const rgb = (token: string) => `rgb(var(${token}) / <alpha-value>)`;

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}', './theme.config.ts'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: rgb('--rgb-brand-50'),
          100: rgb('--rgb-brand-100'),
          200: rgb('--rgb-brand-200'),
          300: rgb('--rgb-brand-300'),
          400: rgb('--rgb-brand-400'),
          500: rgb('--rgb-brand-500'),
          600: rgb('--rgb-brand-600'),
          700: rgb('--rgb-brand-700'),
          800: rgb('--rgb-brand-800'),
          900: rgb('--rgb-brand-900'),
          DEFAULT: rgb('--rgb-brand-default'),
          hover: rgb('--rgb-brand-hover'),
          foreground: rgb('--rgb-brand-fg'),
        },
        accent: {
          50: rgb('--rgb-accent-50'),
          200: rgb('--rgb-accent-200'),
          400: rgb('--rgb-accent-400'),
          500: rgb('--rgb-accent-500'),
          600: rgb('--rgb-accent-600'),
          700: rgb('--rgb-accent-700'),
          DEFAULT: rgb('--rgb-accent-500'),
        },
        ink: {
          50: rgb('--rgb-ink-50'),
          100: rgb('--rgb-ink-100'),
          200: rgb('--rgb-ink-200'),
          300: rgb('--rgb-ink-300'),
          400: rgb('--rgb-ink-400'),
          500: rgb('--rgb-ink-500'),
          600: rgb('--rgb-ink-600'),
          700: rgb('--rgb-ink-700'),
          800: rgb('--rgb-ink-800'),
          900: rgb('--rgb-ink-900'),
          950: rgb('--rgb-ink-950'),
        },
        canvas: rgb('--rgb-canvas'),
        surface: {
          DEFAULT: rgb('--rgb-surface'),
          subtle: rgb('--rgb-surface-subtle'),
          dark: rgb('--rgb-surface-dark'),
          'dark-elevated': rgb('--rgb-surface-dark-elevated'),
        },
        line: {
          DEFAULT: rgb('--rgb-line'),
          strong: rgb('--rgb-line-strong'),
          dark: rgb('--rgb-line-dark'),
        },
        status: {
          success: rgb('--rgb-status-success'),
          warning: rgb('--rgb-status-warning'),
          'warning-soft': rgb('--rgb-status-warning-soft'),
          'warning-border': rgb('--rgb-status-warning-border'),
          danger: rgb('--rgb-status-danger'),
          'danger-soft': rgb('--rgb-status-danger-soft'),
          'danger-border': rgb('--rgb-status-danger-border'),
        },
      },
      fontFamily: {
        sans: [
          'var(--font-inter)',
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
        display: [
          'var(--font-plus-jakarta)',
          'Plus Jakarta Sans',
          'var(--font-inter)',
          'sans-serif',
        ],
        mono: [
          'var(--font-jetbrains-mono)',
          'JetBrains Mono',
          'ui-monospace',
          'monospace',
        ],
      },
      boxShadow: {
        'card-soft': '0 1px 3px rgb(var(--rgb-ink-950) / 0.04)',
        'card-hover': '0 18px 40px rgb(var(--rgb-ink-950) / 0.09)',
        'mockup': '0 32px 90px -24px rgb(var(--rgb-ink-950) / 0.16)',
        'brand-glow': '0 24px 60px -24px rgb(var(--rgb-glow-primary) / 0.28)',
        'brand-pill': '0 4px 20px rgb(var(--rgb-glow-primary) / 0.12)',
      },
    },
  },
  plugins: [],
};

export default config;
