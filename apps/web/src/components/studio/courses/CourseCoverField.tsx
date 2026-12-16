'use client';

import React, { useId, useRef, useState } from 'react';
import { ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
} from '@/lib/client/tenant-client';

interface CourseCoverFieldProps {
  tenantSlug: string;
  value: string;
  onChange: (nextUrl: string) => void;
  onUploadedOrCleared?: (nextUrl: string) => Promise<void> | void;
}

export function CourseCoverField({
  tenantSlug,
  value,
  onChange,
  onUploadedOrCleared,
}: CourseCoverFieldProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewFailedUrl, setPreviewFailedUrl] = useState<string | null>(null);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/v1/storage/course-cover-upload', {
        method: 'POST',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setUploadError(
          extractApiErrorMessage(
            data,
            'Unable to upload cover image. Try PNG, JPG, or WebP (max 5 MB).',
          ),
        );
        return;
      }

      setPreviewFailedUrl(null);
      onChange(data.url);
      await onUploadedOrCleared?.(data.url);
    } catch {
      setUploadError('Network error while uploading cover image.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleClear = async () => {
    setUploadError(null);
    setPreviewFailedUrl(null);
    onChange('');
    await onUploadedOrCleared?.('');
  };

  const showPreview = Boolean(value.trim()) && previewFailedUrl !== value;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={inputId}>Course Cover / Thumbnail</Label>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => void handleFileChange(e.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" />
                Upload Cover Image
              </>
            )}
          </Button>
          {value ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={uploading}
              onClick={() => void handleClear()}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
              Remove
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[200px_1fr] sm:items-center">
        <div className="aspect-video w-full overflow-hidden rounded-lg border border-border bg-muted">
          {showPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value}
              alt="Course cover preview"
              onError={() => setPreviewFailedUrl(value)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-3 text-center text-xs text-muted-foreground">
              <ImageIcon className="h-5 w-5" />
              <span>16:9 Cover Photo</span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Input
            id={inputId}
            value={value}
            onChange={(e) => {
              setPreviewFailedUrl(null);
              onChange(e.target.value);
            }}
            placeholder="Upload an image or paste https://... cover URL"
          />
          <p className="text-xs text-muted-foreground">
            Shown on Featured Learning cards, catalog listings, and social share
            previews. Recommended 1280×720 (PNG, JPG, WebP up to 5 MB).
          </p>
          {uploadError ? (
            <p className="text-xs text-destructive" role="alert">
              {uploadError}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
