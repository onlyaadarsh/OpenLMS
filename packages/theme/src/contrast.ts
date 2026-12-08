import {
  ColorTokenSet,
  ContrastCheckIssue,
  ContrastValidationResult,
  HEX_COLOR_REGEX,
  HSL_TRIPLET_REGEX,
  ThemeConfig,
} from '@openlms/types';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export const WCAG_AA_NORMAL_TEXT = 4.5;
export const WCAG_AA_LARGE_OR_UI = 3.0;

export const TOKEN_CONTRAST_PAIRS: ReadonlyArray<{
  pair: string;
  backgroundToken: keyof ColorTokenSet;
  foregroundToken: keyof ColorTokenSet;
  requiredRatio: number;
}> = [
  {
    pair: 'Background / Foreground',
    backgroundToken: 'background',
    foregroundToken: 'foreground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
  {
    pair: 'Card / Card Foreground',
    backgroundToken: 'card',
    foregroundToken: 'cardForeground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
  {
    pair: 'Popover / Popover Foreground',
    backgroundToken: 'popover',
    foregroundToken: 'popoverForeground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
  {
    pair: 'Primary / Primary Foreground',
    backgroundToken: 'primary',
    foregroundToken: 'primaryForeground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
  {
    pair: 'Secondary / Secondary Foreground',
    backgroundToken: 'secondary',
    foregroundToken: 'secondaryForeground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
  {
    pair: 'Muted / Muted Foreground',
    backgroundToken: 'muted',
    foregroundToken: 'mutedForeground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
  {
    pair: 'Accent / Accent Foreground',
    backgroundToken: 'accent',
    foregroundToken: 'accentForeground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
  {
    pair: 'Destructive / Destructive Foreground',
    backgroundToken: 'destructive',
    foregroundToken: 'destructiveForeground',
    requiredRatio: WCAG_AA_NORMAL_TEXT,
  },
];

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (hue < 60) {
    [rPrime, gPrime, bPrime] = [c, x, 0];
  } else if (hue < 120) {
    [rPrime, gPrime, bPrime] = [x, c, 0];
  } else if (hue < 180) {
    [rPrime, gPrime, bPrime] = [0, c, x];
  } else if (hue < 240) {
    [rPrime, gPrime, bPrime] = [0, x, c];
  } else if (hue < 300) {
    [rPrime, gPrime, bPrime] = [x, 0, c];
  } else {
    [rPrime, gPrime, bPrime] = [c, 0, x];
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / delta + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / delta + 2;
        break;
      default:
        h = (rn - gn) / delta + 4;
        break;
    }
    h *= 60;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function formatHslTriplet(hsl: HslColor): string {
  return `${Math.round(hsl.h)} ${Math.round(hsl.s)}% ${Math.round(hsl.l)}%`;
}

export function parseColorToRgb(color: string): RgbColor {
  const trimmed = color.trim();
  if (HEX_COLOR_REGEX.test(trimmed)) {
    const raw = trimmed.slice(1);
    const expanded =
      raw.length === 3
        ? raw
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : raw;
    return {
      r: parseInt(expanded.slice(0, 2), 16),
      g: parseInt(expanded.slice(2, 4), 16),
      b: parseInt(expanded.slice(4, 6), 16),
    };
  }

  if (HSL_TRIPLET_REGEX.test(trimmed)) {
    const [hStr, sStr, lStr] = trimmed.split(/\s+/);
    return hslToRgb({
      h: parseFloat(hStr),
      s: parseFloat(sStr.replace('%', '')),
      l: parseFloat(lStr.replace('%', '')),
    });
  }

  throw new Error(`Unsupported color format: "${color}"`);
}

export function parseColorToHsl(color: string): HslColor {
  const trimmed = color.trim();
  if (HSL_TRIPLET_REGEX.test(trimmed)) {
    const [hStr, sStr, lStr] = trimmed.split(/\s+/);
    return {
      h: parseFloat(hStr),
      s: parseFloat(sStr.replace('%', '')),
      l: parseFloat(lStr.replace('%', '')),
    };
  }
  return rgbToHsl(parseColorToRgb(trimmed));
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(rgb: RgbColor): number {
  return (
    0.2126 * linearizeChannel(rgb.r) +
    0.7152 * linearizeChannel(rgb.g) +
    0.0722 * linearizeChannel(rgb.b)
  );
}

export function getContrastRatio(colorA: string, colorB: string): number {
  const lumA = getRelativeLuminance(parseColorToRgb(colorA));
  const lumB = getRelativeLuminance(parseColorToRgb(colorB));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function validateColorSetContrast(
  mode: 'light' | 'dark',
  colors: ColorTokenSet,
): ContrastCheckIssue[] {
  return TOKEN_CONTRAST_PAIRS.map((entry) => {
    const bg = colors[entry.backgroundToken];
    const fg = colors[entry.foregroundToken];
    const ratio = getContrastRatio(bg, fg);
    return {
      mode,
      pair: entry.pair,
      backgroundToken: entry.backgroundToken,
      foregroundToken: entry.foregroundToken,
      backgroundValue: bg,
      foregroundValue: fg,
      ratio,
      requiredRatio: entry.requiredRatio,
      passed: ratio >= entry.requiredRatio,
    };
  });
}

export function validateThemeContrast(theme: Pick<ThemeConfig, 'colors'>): ContrastValidationResult {
  const lightIssues = validateColorSetContrast('light', theme.colors.light);
  const darkIssues = validateColorSetContrast('dark', theme.colors.dark);
  const issues = [...lightIssues, ...darkIssues];
  return {
    valid: issues.every((issue) => issue.passed),
    issues,
  };
}

export function autoFixForegroundColor(
  backgroundColor: string,
  preferredForeground: string,
  requiredRatio = WCAG_AA_NORMAL_TEXT,
): string {
  if (getContrastRatio(backgroundColor, preferredForeground) >= requiredRatio) {
    return formatHslTriplet(parseColorToHsl(preferredForeground));
  }

  const fgHsl = parseColorToHsl(preferredForeground);
  const bgLuminance = getRelativeLuminance(parseColorToRgb(backgroundColor));
  const shouldGoLighter = bgLuminance < 0.179;

  // Preserve hue & saturation first while stepping lightness toward readable contrast.
  for (let step = 0; step <= 100; step++) {
    const l = shouldGoLighter
      ? Math.min(100, Math.round(fgHsl.l) + step)
      : Math.max(0, Math.round(fgHsl.l) - step);
    const candidate = formatHslTriplet({ h: fgHsl.h, s: fgHsl.s, l });
    if (getContrastRatio(backgroundColor, candidate) >= requiredRatio) {
      return candidate;
    }
  }

  const white = '0 0% 100%';
  const slate900 = '222 47% 11%';
  return getContrastRatio(backgroundColor, white) >=
    getContrastRatio(backgroundColor, slate900)
    ? white
    : slate900;
}

function autoFixColorSet(colors: ColorTokenSet): ColorTokenSet {
  const updated: ColorTokenSet = { ...colors };
  for (const entry of TOKEN_CONTRAST_PAIRS) {
    updated[entry.foregroundToken] = autoFixForegroundColor(
      updated[entry.backgroundToken],
      updated[entry.foregroundToken],
      entry.requiredRatio,
    );
  }
  return updated;
}

export function autoFixThemeContrast(theme: ThemeConfig): ThemeConfig {
  return {
    ...theme,
    colors: {
      light: autoFixColorSet(theme.colors.light),
      dark: autoFixColorSet(theme.colors.dark),
    },
  };
}
