'use client';

import React, { useEffect, useState } from 'react';
import { Film, Loader2 } from 'lucide-react';

interface VideoPosterThumbnailProps {
  posterUrl?: string;
  title: string;
  active?: boolean;
  className?: string;
}

/**
 * Displays a video poster image cleanly and falls back once on load error so
 * broken/missing poster URLs are never repeatedly retried across renders.
 */
export function VideoPosterThumbnail({
  posterUrl,
  title,
  active = false,
  className = 'h-16 w-28 shrink-0 rounded-md border border-border',
}: VideoPosterThumbnailProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!posterUrl || failedUrl !== posterUrl) {
      setFailedUrl(null);
    }
  }, [posterUrl, failedUrl]);

  if (posterUrl && failedUrl !== posterUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={posterUrl}
        alt={title}
        loading="lazy"
        onError={() => setFailedUrl(posterUrl)}
        className={`${className} object-cover`}
      />
    );
  }

  return (
    <div className={`${className} flex items-center justify-center bg-muted`}>
      {active ? (
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      ) : (
        <Film className="h-5 w-5 text-muted-foreground" />
      )}
    </div>
  );
}
