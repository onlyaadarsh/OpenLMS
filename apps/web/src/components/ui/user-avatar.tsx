'use client';

import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export function getNameInitials(name?: string | null, email?: string | null): string {
  const cleanedName = (name || '').trim();
  if (cleanedName && !cleanedName.includes('@')) {
    const parts = cleanedName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
    }
    return parts[0].charAt(0).toUpperCase();
  }

  const cleanedEmail = (cleanedName.includes('@') ? cleanedName : email || '').trim();
  if (cleanedEmail) {
    const localPart = cleanedEmail.split('@')[0] || '';
    if (localPart) {
      const emailParts = localPart.split(/[._-]+/).filter(Boolean);
      if (emailParts.length >= 2) {
        return `${emailParts[0].charAt(0)}${emailParts[1].charAt(0)}`.toUpperCase();
      }
      return localPart.charAt(0).toUpperCase();
    }
  }

  return 'U';
}

export interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  email?: string | null;
  alt?: string;
  className?: string;
  textClassName?: string;
}

export function UserAvatar({
  src,
  name,
  email,
  alt,
  className,
  textClassName,
}: UserAvatarProps) {
  const trimmedSrc = (src || '').trim();
  const [imgFailed, setImgFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [trimmedSrc]);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) {
      setImgFailed(true);
    }
  }, [trimmedSrc]);

  const initials = getNameInitials(name, email);

  if (!trimmedSrc || imgFailed) {
    return (
      <span
        aria-label={alt || name || email || 'User avatar'}
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary',
          className,
          textClassName,
        )}
      >
        {initials}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={imgRef}
      src={trimmedSrc}
      alt={alt || name || email || 'User avatar'}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={cn(
        'h-7 w-7 shrink-0 rounded-full border border-border object-cover',
        className,
      )}
    />
  );
}
