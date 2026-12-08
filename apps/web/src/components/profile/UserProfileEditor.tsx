'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  Save,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { TenantRole } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

function formatRoleBadges(isSuperAdmin: boolean, roles: TenantRole[] = []) {
  const labels: string[] = [];
  if (isSuperAdmin) labels.push('Super Admin');
  for (const role of roles) {
    if (
      role === TenantRole.TENANT_OWNER ||
      role === TenantRole.TENANT_ADMIN
    ) {
      labels.push('Admin');
    } else if (role === TenantRole.INSTRUCTOR) {
      labels.push('Instructor');
    } else if (role === TenantRole.REVIEWER) {
      labels.push('Reviewer');
    } else if (role === TenantRole.LEARNER) {
      labels.push('Learner');
    }
  }
  const unique = Array.from(new Set(labels));
  return unique.length > 0 ? unique : ['Member'];
}

export function UserProfileEditor({
  title = 'Personal Profile',
  description = 'Update your display name, contact phone, and profile photo.',
}: {
  title?: string;
  description?: string;
}) {
  const { tenant, basePath, actor, refreshActor } = useTenantContext();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [firstName, setFirstName] = useState(actor?.firstName || '');
  const [lastName, setLastName] = useState(actor?.lastName || '');
  const [mobileNumber, setMobileNumber] = useState(actor?.mobileNumber || '');
  const [profilePictureUrl, setProfilePictureUrl] = useState(
    actor?.profilePictureUrl || '',
  );

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!actor) return;
    setFirstName(actor.firstName || '');
    setLastName(actor.lastName || '');
    setMobileNumber(actor.mobileNumber || '');
    setProfilePictureUrl(actor.profilePictureUrl || '');
  }, [actor]);

  if (!actor) {
    return null;
  }

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    setSavedNotice(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/v1/storage/avatar-upload', {
        method: 'POST',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setError(
          data.message || 'Unable to upload profile picture. Use PNG, JPG, or WebP.',
        );
        return;
      }
      setProfilePictureUrl(data.url);
    } catch {
      setError('Network error while uploading profile picture.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(null);

    try {
      const res = await fetch('/api/v1/auth/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          mobileNumber: mobileNumber.trim() || undefined,
          profilePictureUrl: profilePictureUrl.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to save profile updates.');
        return;
      }

      await refreshActor();
      setSavedNotice('Your profile has been updated.');
    } catch {
      setError('Network error while saving profile.');
    } finally {
      setSaving(false);
    }
  };

  const fullName =
    [firstName, lastName].filter(Boolean).join(' ').trim() || actor.email;
  const initials = fullName.charAt(0).toUpperCase();
  const roleBadges = formatRoleBadges(actor.isSuperAdmin, actor.roles);

  return (
    <Card id="profile">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">{title}</CardTitle>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {roleBadges.map((role) => (
              <Badge key={role} variant="secondary" className="text-[11px]">
                {role}
              </Badge>
            ))}
          </div>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSave} className="space-y-5">
          {/* Avatar Upload Row */}
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-muted/20 p-3.5">
            {profilePictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profilePictureUrl}
                alt={fullName}
                className="h-14 w-14 rounded-full border border-border object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-lg font-bold text-primary">
                {initials}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handlePhotoUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploadingPhoto ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {profilePictureUrl ? 'Change Photo' : 'Upload Photo'}
                </Button>
                {profilePictureUrl ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setProfilePictureUrl('')}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                    Remove
                  </Button>
                ) : null}
              </div>
              <p className="text-[11px] text-muted-foreground">
                PNG, JPG, or WebP up to 5 MB. Click Save Profile below to apply.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-first-name">First Name</Label>
              <Input
                id="profile-first-name"
                required
                minLength={2}
                maxLength={60}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-last-name">Last Name</Label>
              <Input
                id="profile-last-name"
                required
                minLength={1}
                maxLength={60}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                value={actor.email}
                disabled
                readOnly
                className="bg-muted/40"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-mobile">Phone Number (Optional)</Label>
              <Input
                id="profile-mobile"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+1 (555) 000-0000"
                maxLength={30}
              />
            </div>
          </div>

          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          {savedNotice ? (
            <p className="flex items-center gap-1.5 text-xs text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {savedNotice}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="submit" size="sm" disabled={saving || uploadingPhoto}>
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Profile'}
            </Button>

            <Link
              href={withBasePath(basePath, '/forgot-password')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Reset Password
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
