import { describe, expect, it } from 'vitest';
import { ThemeConfigSchema } from '@openlms/types';
import {
  autoFixForegroundColor,
  autoFixThemeContrast,
  compileThemeToCss,
  createDefaultThemeConfig,
  getContrastRatio,
  getGoogleFontsStylesheetUrl,
  resolveTenantCopy,
  THEME_PRESETS,
  ThemePresetId,
  validateThemeContrast,
} from '../index';

describe('@openlms/theme engine', () => {
  it('computes exact WCAG contrast ratios', () => {
    expect(getContrastRatio('#000000', '#ffffff')).toBe(21);
    expect(getContrastRatio('0 0% 0%', '0 0% 100%')).toBe(21);
  });

  it('ships all starter industry presets passing WCAG 2.1 AA contrast', () => {
    for (const presetId of Object.keys(THEME_PRESETS) as ThemePresetId[]) {
      const theme = createDefaultThemeConfig('Test Academy', presetId);
      const parsed = ThemeConfigSchema.safeParse(theme);
      expect(parsed.success).toBe(true);

      const contrast = validateThemeContrast(theme);
      expect(contrast.valid).toBe(true);
    }
  });

  it('detects failing contrast and auto-fixes foreground colors to >= 4.5:1', () => {
    const theme = createDefaultThemeConfig('Bright Academy');
    theme.colors.light.primary = '#facc15'; // bright yellow
    theme.colors.light.primaryForeground = '#ffffff'; // poor contrast on yellow

    const failing = validateThemeContrast(theme);
    expect(failing.valid).toBe(false);
    const primaryIssue = failing.issues.find(
      (i) => i.mode === 'light' && i.foregroundToken === 'primaryForeground',
    );
    expect(primaryIssue?.passed).toBe(false);

    const fixed = autoFixThemeContrast(theme);
    const revalidated = validateThemeContrast(fixed);
    expect(revalidated.valid).toBe(true);

    const fixedFg = autoFixForegroundColor('#facc15', '#ffffff');
    expect(getContrastRatio('#facc15', fixedFg)).toBeGreaterThanOrEqual(4.5);
  });

  it('compiles safe CSS variables and sanitizes unknown fonts/radii', () => {
    const theme = createDefaultThemeConfig('Executive Institute', 'executive-coaching');
    theme.typography.headingFont = 'EvilFont; } body { display: none';
    theme.shape.radius = '10px; position: fixed';

    const css = compileThemeToCss(theme);
    expect(css).toContain(':root {');
    expect(css).toContain('.dark {');
    expect(css).toContain('--primary:');
    expect(css).toContain('--radius: 0.5rem;');
    expect(css).not.toContain('EvilFont');
    expect(css).not.toContain('position: fixed');

    const fontUrl = getGoogleFontsStylesheetUrl(theme.typography);
    expect(fontUrl).toContain('fonts.googleapis.com');
    expect(fontUrl).not.toContain('EvilFont');
  });

  it('resolves tenant copy overrides with sensible defaults', () => {
    const dict = resolveTenantCopy({
      en: {
        'course.plural': 'Programs',
        'cta.enroll': 'Join Cohort',
      },
    });
    expect(dict['course.plural']).toBe('Programs');
    expect(dict['cta.enroll']).toBe('Join Cohort');
    expect(dict['lesson.plural']).toBe('Lessons');
  });
});
