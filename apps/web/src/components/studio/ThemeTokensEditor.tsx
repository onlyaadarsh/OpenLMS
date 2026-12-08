'use client';

import React from 'react';
import {
  ButtonVariant,
  CardVariant,
  ColorTokenSet,
  DefaultColorMode,
  FontScale,
  ThemeConfig,
  ThemeModePolicy,
} from '@openlms/types';
import {
  ALLOWED_FONTS,
  createDefaultThemeConfig,
  THEME_PRESETS,
  ThemePresetId,
} from '@openlms/theme';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { colorToHex, hexToHslTriplet } from '@/lib/studio/color-utils';

const EDITABLE_COLOR_TOKENS: Array<{
  key: keyof ColorTokenSet;
  label: string;
}> = [
  { key: 'primary', label: 'Primary Brand' },
  { key: 'primaryForeground', label: 'Primary Text' },
  { key: 'background', label: 'Page Background' },
  { key: 'foreground', label: 'Body Text' },
  { key: 'card', label: 'Card Surface' },
  { key: 'cardForeground', label: 'Card Text' },
  { key: 'secondary', label: 'Secondary Surface' },
  { key: 'secondaryForeground', label: 'Secondary Text' },
  { key: 'muted', label: 'Muted Surface' },
  { key: 'mutedForeground', label: 'Muted Text' },
  { key: 'accent', label: 'Accent Surface' },
  { key: 'accentForeground', label: 'Accent Text' },
  { key: 'destructive', label: 'Destructive / Error' },
  { key: 'destructiveForeground', label: 'Error Text' },
  { key: 'border', label: 'Border / Divider' },
];

const RADIUS_OPTIONS = [
  { label: 'None (0px)', value: '0px' },
  { label: 'Subtle (0.25rem)', value: '0.25rem' },
  { label: 'Balanced (0.5rem)', value: '0.5rem' },
  { label: 'Soft (0.75rem)', value: '0.75rem' },
  { label: 'Rounded (1rem)', value: '1rem' },
];

export function ThemeTokensEditor({
  theme,
  activeColorMode,
  onColorModeChange,
  onChange,
}: {
  theme: ThemeConfig;
  activeColorMode: 'light' | 'dark';
  onColorModeChange: (mode: 'light' | 'dark') => void;
  onChange: (nextTheme: ThemeConfig) => void;
}) {
  const applyPreset = (presetId: ThemePresetId) => {
    const presetTheme = createDefaultThemeConfig(
      theme.branding.brandName,
      presetId,
    );
    onChange({
      ...theme,
      presetId,
      colors: presetTheme.colors,
      typography: presetTheme.typography,
      shape: presetTheme.shape,
      components: presetTheme.components,
      copy: {
        ...theme.copy,
        en: {
          ...(presetTheme.copy?.en ?? {}),
          ...(theme.copy?.en ?? {}),
        },
      },
    });
  };

  const updateColorToken = (key: keyof ColorTokenSet, value: string) => {
    const nextColors = {
      ...theme.colors,
      [activeColorMode]: {
        ...theme.colors[activeColorMode],
        [key]: value,
        ...(key === 'primary' ? { ring: value } : {}),
        ...(key === 'border' ? { input: value } : {}),
      },
    };
    onChange({ ...theme, colors: nextColors });
  };

  const activePalette = theme.colors[activeColorMode];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label>Industry Starter Preset</Label>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((id) => {
            const preset = THEME_PRESETS[id];
            const selected = theme.presetId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`flex items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                  selected
                    ? 'border-primary bg-primary/5 font-semibold text-foreground'
                    : 'border-border hover:bg-accent'
                }`}
              >
                <span>{preset.label}</span>
                <span
                  className="h-3.5 w-3.5 rounded-full border border-border"
                  style={{ backgroundColor: `hsl(${preset.lightPrimary})` }}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-foreground">Brand Identity</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="studio-brand-name">Brand Name</Label>
            <Input
              id="studio-brand-name"
              value={theme.branding.brandName}
              onChange={(e) =>
                onChange({
                  ...theme,
                  branding: { ...theme.branding, brandName: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="studio-logo-url">Logo Image URL</Label>
            <Input
              id="studio-logo-url"
              value={theme.branding.logoLightUrl || ''}
              onChange={(e) =>
                onChange({
                  ...theme,
                  branding: {
                    ...theme.branding,
                    logoLightUrl: e.target.value || undefined,
                  },
                })
              }
              placeholder="https://..."
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="studio-tagline">Tagline</Label>
          <Input
            id="studio-tagline"
            value={theme.branding.tagline || ''}
            onChange={(e) =>
              onChange({
                ...theme,
                branding: { ...theme.branding, tagline: e.target.value },
              })
            }
          />
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            Palette Tokens
          </h3>
          <div className="inline-flex rounded-md border border-border p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onColorModeChange('light')}
              className={`rounded px-2.5 py-1 ${
                activeColorMode === 'light'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground'
              }`}
            >
              Light Mode
            </button>
            <button
              type="button"
              onClick={() => onColorModeChange('dark')}
              className={`rounded px-2.5 py-1 ${
                activeColorMode === 'dark'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground'
              }`}
            >
              Dark Mode
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {EDITABLE_COLOR_TOKENS.map(({ key, label }) => {
            const currentVal = activePalette[key];
            const hexVal = colorToHex(currentVal);
            return (
              <div
                key={key}
                className="flex items-center gap-2 rounded-md border border-border bg-background p-2"
              >
                <input
                  type="color"
                  aria-label={`${activeColorMode} ${label} picker`}
                  value={hexVal}
                  onChange={(e) =>
                    updateColorToken(key, hexToHslTriplet(e.target.value))
                  }
                  className="h-8 w-8 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">
                    {label}
                  </p>
                  <input
                    type="text"
                    aria-label={`${activeColorMode} ${label} value`}
                    value={currentVal}
                    onChange={(e) => updateColorToken(key, e.target.value)}
                    className="w-full bg-transparent font-mono text-[11px] text-muted-foreground focus:outline-none"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-foreground">
          Typography, Shape &amp; Mode Policy
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="heading-font">Heading Font</Label>
            <select
              id="heading-font"
              value={theme.typography.headingFont}
              onChange={(e) =>
                onChange({
                  ...theme,
                  typography: {
                    ...theme.typography,
                    headingFont: e.target.value,
                  },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              {ALLOWED_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} ({f.category})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="body-font">Body Font</Label>
            <select
              id="body-font"
              value={theme.typography.bodyFont}
              onChange={(e) =>
                onChange({
                  ...theme,
                  typography: {
                    ...theme.typography,
                    bodyFont: e.target.value,
                  },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              {ALLOWED_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} ({f.category})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="font-scale">Text Size Scale</Label>
            <select
              id="font-scale"
              value={theme.typography.scale}
              onChange={(e) =>
                onChange({
                  ...theme,
                  typography: {
                    ...theme.typography,
                    scale: e.target.value as FontScale,
                  },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value={FontScale.COMPACT}>Compact (15px)</option>
              <option value={FontScale.DEFAULT}>Default (16px)</option>
              <option value={FontScale.COMFORTABLE}>Comfortable (17px)</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="shape-radius">Corner Radius</Label>
            <select
              id="shape-radius"
              value={theme.shape.radius}
              onChange={(e) =>
                onChange({
                  ...theme,
                  shape: { ...theme.shape, radius: e.target.value },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              {RADIUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="btn-variant">Button Style</Label>
            <select
              id="btn-variant"
              value={theme.components.buttonVariant}
              onChange={(e) =>
                onChange({
                  ...theme,
                  components: {
                    ...theme.components,
                    buttonVariant: e.target.value as ButtonVariant,
                  },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value={ButtonVariant.ROUNDED}>Rounded</option>
              <option value={ButtonVariant.PILL}>Pill</option>
              <option value={ButtonVariant.SHARP}>Sharp</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="card-variant">Card Style</Label>
            <select
              id="card-variant"
              value={theme.components.cardVariant}
              onChange={(e) =>
                onChange({
                  ...theme,
                  components: {
                    ...theme.components,
                    cardVariant: e.target.value as CardVariant,
                  },
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value={CardVariant.BORDERED}>Bordered</option>
              <option value={CardVariant.ELEVATED}>Elevated Shadow</option>
              <option value={CardVariant.FLAT}>Flat Surface</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="mode-policy">Color Mode Policy</Label>
            <select
              id="mode-policy"
              value={theme.modePolicy}
              onChange={(e) =>
                onChange({
                  ...theme,
                  modePolicy: e.target.value as ThemeModePolicy,
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value={ThemeModePolicy.USER_TOGGLE}>
                Allow Learner Toggle
              </option>
              <option value={ThemeModePolicy.LIGHT_ONLY}>Light Only</option>
              <option value={ThemeModePolicy.DARK_ONLY}>Dark Only</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="default-mode">Default Mode</Label>
            <select
              id="default-mode"
              value={theme.defaultMode}
              onChange={(e) =>
                onChange({
                  ...theme,
                  defaultMode: e.target.value as DefaultColorMode,
                })
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value={DefaultColorMode.LIGHT}>Light</option>
              <option value={DefaultColorMode.DARK}>Dark</option>
              <option value={DefaultColorMode.SYSTEM}>Match System</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
