'use client';

import React from 'react';
import { Award, QrCode } from 'lucide-react';
import type { CertificateTemplateConfig } from '@openlms/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function CertificateDesignerPanel({
  brandName,
  template,
  primaryColor,
  onChange,
}: {
  brandName: string;
  template: CertificateTemplateConfig;
  primaryColor: string;
  onChange: (next: CertificateTemplateConfig) => void;
}) {
  const isLandscape = template.orientation !== 'portrait';
  const accentStyle =
    template.accentColor || (primaryColor.startsWith('#') ? primaryColor : '#2563eb');

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Award className="h-4 w-4 text-primary" />
            Template Fields
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Orientation</Label>
              <Select
                value={template.orientation}
                onValueChange={(value) =>
                  onChange({
                    ...template,
                    orientation: value as 'landscape' | 'portrait',
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Orientation" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="landscape">Landscape (A4)</SelectItem>
                  <SelectItem value="portrait">Portrait (A4)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Accent Border Color</Label>
              <Input
                value={template.accentColor || ''}
                onChange={(e) =>
                  onChange({
                    ...template,
                    accentColor: e.target.value.trim() || undefined,
                  })
                }
                placeholder="#2563eb or 221 83% 53%"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Certificate Title</Label>
            <Input
              value={template.title}
              onChange={(e) => onChange({ ...template, title: e.target.value })}
              placeholder="Certificate of Completion"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Subtitle / Intro Line</Label>
            <Input
              value={template.subtitle}
              onChange={(e) =>
                onChange({ ...template, subtitle: e.target.value })
              }
              placeholder="This is to certify that"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Signatory Name</Label>
              <Input
                value={template.signatoryName || ''}
                onChange={(e) =>
                  onChange({
                    ...template,
                    signatoryName: e.target.value || undefined,
                  })
                }
                placeholder="Dr. Grace Hopper"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Signatory Title</Label>
              <Input
                value={template.signatoryTitle || ''}
                onChange={(e) =>
                  onChange({
                    ...template,
                    signatoryTitle: e.target.value || undefined,
                  })
                }
                placeholder="Academic Director"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-sm">
            <input
              type="checkbox"
              checked={template.showQrVerification !== false}
              onChange={(e) =>
                onChange({
                  ...template,
                  showQrVerification: e.target.checked,
                })
              }
            />
            Embed public verification QR badge on PDF
          </label>
        </CardContent>
      </Card>

      <div className="lg:col-span-7">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Live Certificate Preview</CardTitle>
          </CardHeader>
          <CardContent className="flex justify-center bg-muted/30 p-6">
            <div
              className={`relative flex w-full flex-col justify-between rounded-sm bg-[#fffdf9] p-8 text-center text-slate-900 shadow-lg ${
                isLandscape ? 'aspect-[1.414/1] max-w-2xl' : 'aspect-[1/1.414] max-w-md'
              }`}
              style={{
                border: `6px solid ${
                  accentStyle.startsWith('#')
                    ? accentStyle
                    : `hsl(${accentStyle})`
                }`,
              }}
            >
              <div className="border border-slate-200 p-6 h-full flex flex-col justify-between">
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
                    {brandName}
                  </p>
                  <h2 className="font-heading text-2xl font-bold text-slate-900">
                    {template.title || 'Certificate of Completion'}
                  </h2>
                  <p className="pt-2 text-xs text-slate-500">
                    {template.subtitle || 'This is to certify that'}
                  </p>
                </div>

                <div className="my-4 space-y-2">
                  <p className="font-heading text-3xl font-bold tracking-tight text-slate-950">
                    Ada Lovelace
                  </p>
                  <div className="mx-auto h-0.5 w-48 bg-primary/60" />
                  <p className="pt-1 text-xs text-slate-500">
                    has successfully completed the program
                  </p>
                  <p className="text-base font-semibold text-primary">
                    Executive Leadership &amp; Systems Architecture
                  </p>
                </div>

                <div className="flex items-end justify-between border-t border-slate-200 pt-4 text-left text-[11px] text-slate-600">
                  <div>
                    <p className="font-semibold text-slate-800">ISSUED ON</p>
                    <p>December 8, 2026</p>
                    <p className="mt-1 font-mono text-[10px]">
                      ID: OLMS-DEMO-2026
                    </p>
                  </div>

                  {template.signatoryName || template.signatoryTitle ? (
                    <div className="text-center">
                      <div className="mx-auto mb-1 w-32 border-t border-slate-400" />
                      {template.signatoryName ? (
                        <p className="font-semibold text-slate-900">
                          {template.signatoryName}
                        </p>
                      ) : null}
                      {template.signatoryTitle ? (
                        <p className="text-[10px] text-slate-500">
                          {template.signatoryTitle}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {template.showQrVerification !== false ? (
                    <div className="flex flex-col items-center gap-1">
                      <div className="flex h-12 w-12 items-center justify-center rounded border border-slate-300 bg-white">
                        <QrCode className="h-8 w-8 text-slate-800" />
                      </div>
                      <span className="text-[9px]">Scan to verify</span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
