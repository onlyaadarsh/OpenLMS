import {
  ColorTokenSet,
  FontScale,
  ThemeConfig,
  TypographyConfig,
} from '@openlms/types';
import { formatHslTriplet, parseColorToHsl } from './contrast';
import { ALLOWED_FONTS, AllowedFontSpec } from './tokens';

const FONT_MAP = new Map<string, AllowedFontSpec>(
  ALLOWED_FONTS.map((font) => [font.id.toLowerCase(), font]),
);

const SCALE_TO_PX: Record<FontScale, string> = {
  [FontScale.COMPACT]: '15px',
  [FontScale.DEFAULT]: '16px',
  [FontScale.COMFORTABLE]: '17px',
};

export function resolveAllowedFont(fontName: string): AllowedFontSpec {
  return (
    FONT_MAP.get(fontName.trim().toLowerCase()) ??
    FONT_MAP.get('inter')!
  );
}

export function toCssHslTriplet(color: string): string {
  return formatHslTriplet(parseColorToHsl(color));
}

export function compileColorSetVariables(
  colors: ColorTokenSet,
): Record<string, string> {
  return {
    '--background': toCssHslTriplet(colors.background),
    '--foreground': toCssHslTriplet(colors.foreground),
    '--card': toCssHslTriplet(colors.card),
    '--card-foreground': toCssHslTriplet(colors.cardForeground),
    '--popover': toCssHslTriplet(colors.popover),
    '--popover-foreground': toCssHslTriplet(colors.popoverForeground),
    '--primary': toCssHslTriplet(colors.primary),
    '--primary-foreground': toCssHslTriplet(colors.primaryForeground),
    '--secondary': toCssHslTriplet(colors.secondary),
    '--secondary-foreground': toCssHslTriplet(colors.secondaryForeground),
    '--muted': toCssHslTriplet(colors.muted),
    '--muted-foreground': toCssHslTriplet(colors.mutedForeground),
    '--accent': toCssHslTriplet(colors.accent),
    '--accent-foreground': toCssHslTriplet(colors.accentForeground),
    '--destructive': toCssHslTriplet(colors.destructive),
    '--destructive-foreground': toCssHslTriplet(colors.destructiveForeground),
    '--border': toCssHslTriplet(colors.border),
    '--input': toCssHslTriplet(colors.input),
    '--ring': toCssHslTriplet(colors.ring),
  };
}

export function compileThemeVariablesMap(
  theme: ThemeConfig,
): { light: Record<string, string>; dark: Record<string, string> } {
  const headingFont = resolveAllowedFont(theme.typography.headingFont);
  const bodyFont = resolveAllowedFont(theme.typography.bodyFont);
  const safeRadius = /^(?:0|0px|\d+(?:\.\d+)?(?:rem|px))$/.test(
    theme.shape.radius.trim(),
  )
    ? theme.shape.radius.trim()
    : '0.5rem';

  const shared = {
    '--radius': safeRadius,
    '--font-heading': headingFont.cssFamily,
    '--font-sans': bodyFont.cssFamily,
    '--font-base-size': SCALE_TO_PX[theme.typography.scale] ?? '16px',
  };

  return {
    light: {
      ...compileColorSetVariables(theme.colors.light),
      ...shared,
    },
    dark: {
      ...compileColorSetVariables(theme.colors.dark),
      ...shared,
    },
  };
}

function serializeDeclarations(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join('\n');
}

export function compileThemeToCss(theme: ThemeConfig): string {
  const { light, dark } = compileThemeVariablesMap(theme);
  return `:root {\n${serializeDeclarations(light)}\n}\n\n.dark {\n${serializeDeclarations(dark)}\n}`;
}

export function getGoogleFontsStylesheetUrl(
  typography: TypographyConfig,
): string | null {
  const fonts = new Set<string>();
  const heading = resolveAllowedFont(typography.headingFont);
  const body = resolveAllowedFont(typography.bodyFont);
  fonts.add(heading.googleFontQuery);
  fonts.add(body.googleFontQuery);

  if (fonts.size === 0) return null;
  const familyParams = Array.from(fonts)
    .map((query) => `family=${query}`)
    .join('&');
  return `https://fonts.googleapis.com/css2?${familyParams}&display=swap`;
}
