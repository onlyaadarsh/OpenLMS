'use client';

import React, { useRef, useState } from 'react';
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
import { Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';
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
  const { tenant } = useTenantContext();
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const faviconInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<
    'logoLightUrl' | 'faviconUrl' | null
  >(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleBrandAssetUpload = async (
    field: 'logoLightUrl' | 'faviconUrl',
    file: File | undefined,
  ) => {
    if (!file) return;
    setUploadingTarget(field);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/v1/storage/brand-upload', {
        method: 'POST',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setUploadError(
          data.message || 'Unable to upload brand image. Try PNG, JPG, or WebP.',
        );
        return;
      }
      onChange({
        ...theme,
        branding: {
          ...theme.branding,
          [field]: data.url,
        },
      });
    } catch {
      setUploadError('Network error while uploading image.');
    } finally {
      setUploadingTarget(null);
    }
  };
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

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3">
            <Label>Brand Logo</Label>
            <div className="flex items-center gap-3">
              {theme.branding.logoLightUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={theme.branding.logoLightUrl}
                  alt="Brand logo preview"
                  className="h-10 w-10 rounded-md border border-border bg-background object-contain p-1"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-dashed border-border bg-background text-muted-foreground">
                  <ImageIcon className="h-4 w-4" />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/x-icon"
                  className="hidden"
                  onChange={(e) => {
                    void handleBrandAssetUpload(
                      'logoLightUrl',
                      e.target.files?.[0],
                    );
                    e.target.value = '';
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingTarget === 'logoLightUrl'}
                  onClick={() => logoInputRef.current?.click()}
                >
                  {uploadingTarget === 'logoLightUrl' ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {theme.branding.logoLightUrl ? 'Replace Logo' : 'Upload Logo'}
                </Button>
                {theme.branding.logoLightUrl ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Remove logo"
                    onClick={() =>
                      onChange({
                        ...theme,
                        branding: {
                          ...theme.branding,
                          logoLightUrl: undefined,
                        },
                      })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                ) : null}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              PNG, JPG, WebP up to 5MB. Shown in site header and certificates.
            </p>
          </div>

          <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3">
            <Label>Brand Icon / Favicon</Label>
            <div className="flex items-center gap-3">
              {theme.branding.faviconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={theme.branding.faviconUrl}
                  alt="Brand icon preview"
                  className="h-10 w-10 rounded-md border border-border bg-background object-contain p-1"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-dashed border-border bg-background text-muted-foreground">
                  <ImageIcon className="h-4 w-4" />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={faviconInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/x-icon"
                  className="hidden"
                  onChange={(e) => {
                    void handleBrandAssetUpload(
                      'faviconUrl',
                      e.target.files?.[0],
                    );
                    e.target.value = '';
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingTarget === 'faviconUrl'}
                  onClick={() => faviconInputRef.current?.click()}
                >
                  {uploadingTarget === 'faviconUrl' ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {theme.branding.faviconUrl ? 'Replace Icon' : 'Upload Icon'}
                </Button>
                {theme.branding.faviconUrl ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Remove brand icon"
                    onClick={() =>
                      onChange({
                        ...theme,
                        branding: {
                          ...theme.branding,
                          faviconUrl: undefined,
                        },
                      })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                ) : null}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Square icon (PNG or ICO) used in browser tabs.
            </p>
          </div>
        </div>

        {uploadError ? (
          <p className="text-xs text-destructive" role="alert">
            {uploadError}
          </p>
        ) : null}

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
            <Select
              value={theme.typography.headingFont}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  typography: {
                    ...theme.typography,
                    headingFont: value,
                  },
                })
              }
            >
              <SelectTrigger id="heading-font">
                <SelectValue placeholder="Heading Font" />
              </SelectTrigger>
              <SelectContent>
                {ALLOWED_FONTS.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.label} ({f.category})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="body-font">Body Font</Label>
            <Select
              value={theme.typography.bodyFont}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  typography: {
                    ...theme.typography,
                    bodyFont: value,
                  },
                })
              }
            >
              <SelectTrigger id="body-font">
                <SelectValue placeholder="Body Font" />
              </SelectTrigger>
              <SelectContent>
                {ALLOWED_FONTS.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.label} ({f.category})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="font-scale">Text Size Scale</Label>
            <Select
              value={theme.typography.scale}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  typography: {
                    ...theme.typography,
                    scale: value as FontScale,
                  },
                })
              }
            >
              <SelectTrigger id="font-scale">
                <SelectValue placeholder="Text Size Scale" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FontScale.COMPACT}>Compact (15px)</SelectItem>
                <SelectItem value={FontScale.DEFAULT}>Default (16px)</SelectItem>
                <SelectItem value={FontScale.COMFORTABLE}>
                  Comfortable (17px)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="shape-radius">Corner Radius</Label>
            <Select
              value={theme.shape.radius}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  shape: { ...theme.shape, radius: value },
                })
              }
            >
              <SelectTrigger id="shape-radius">
                <SelectValue placeholder="Corner Radius" />
              </SelectTrigger>
              <SelectContent>
                {RADIUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="btn-variant">Button Style</Label>
            <Select
              value={theme.components.buttonVariant}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  components: {
                    ...theme.components,
                    buttonVariant: value as ButtonVariant,
                  },
                })
              }
            >
              <SelectTrigger id="btn-variant">
                <SelectValue placeholder="Button Style" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ButtonVariant.ROUNDED}>Rounded</SelectItem>
                <SelectItem value={ButtonVariant.PILL}>Pill</SelectItem>
                <SelectItem value={ButtonVariant.SHARP}>Sharp</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="card-variant">Card Style</Label>
            <Select
              value={theme.components.cardVariant}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  components: {
                    ...theme.components,
                    cardVariant: value as CardVariant,
                  },
                })
              }
            >
              <SelectTrigger id="card-variant">
                <SelectValue placeholder="Card Style" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={CardVariant.BORDERED}>Bordered</SelectItem>
                <SelectItem value={CardVariant.ELEVATED}>
                  Elevated Shadow
                </SelectItem>
                <SelectItem value={CardVariant.FLAT}>Flat Surface</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="mode-policy">Color Mode Policy</Label>
            <Select
              value={theme.modePolicy}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  modePolicy: value as ThemeModePolicy,
                })
              }
            >
              <SelectTrigger id="mode-policy">
                <SelectValue placeholder="Color Mode Policy" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ThemeModePolicy.USER_TOGGLE}>
                  Allow Learner Toggle
                </SelectItem>
                <SelectItem value={ThemeModePolicy.LIGHT_ONLY}>
                  Light Only
                </SelectItem>
                <SelectItem value={ThemeModePolicy.DARK_ONLY}>
                  Dark Only
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="default-mode">Default Mode</Label>
            <Select
              value={theme.defaultMode}
              onValueChange={(value) =>
                onChange({
                  ...theme,
                  defaultMode: value as DefaultColorMode,
                })
              }
            >
              <SelectTrigger id="default-mode">
                <SelectValue placeholder="Default Mode" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DefaultColorMode.LIGHT}>Light</SelectItem>
                <SelectItem value={DefaultColorMode.DARK}>Dark</SelectItem>
                <SelectItem value={DefaultColorMode.SYSTEM}>
                  Match System
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </div>
  );
}
