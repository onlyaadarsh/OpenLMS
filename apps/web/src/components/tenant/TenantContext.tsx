'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type {
  AuthenticatedActor,
  ResolvedTenantContext,
  ThemeConfig,
} from '@openlms/types';
import {
  compileThemeToCss,
  getGoogleFontsStylesheetUrl,
  resolveTenantCopy,
} from '@openlms/theme';
import {
  canAccessStudio,
  fetchCurrentActor,
} from '@/lib/client/auth-session';

export interface ThemePreviewMessage {
  type: 'OPENLMS_THEME_PREVIEW';
  theme: ThemeConfig;
  previewMode?: 'light' | 'dark';
}

interface TenantContextValue {
  tenant: ResolvedTenantContext;
  theme: ThemeConfig;
  copy: Record<string, string>;
  basePath: string;
  actor: AuthenticatedActor | null;
  actorLoading: boolean;
  isStudioAdmin: boolean;
  refreshActor: () => Promise<AuthenticatedActor | null>;
}

const TenantContext = createContext<TenantContextValue | null>(null);

export function TenantProvider({
  tenant,
  theme: initialTheme,
  copy: initialCopy,
  basePath,
  children,
}: {
  tenant: ResolvedTenantContext;
  theme: ThemeConfig;
  copy: Record<string, string>;
  basePath: string;
  children: React.ReactNode;
}) {
  const [theme, setTheme] = useState<ThemeConfig>(initialTheme);
  const [copy, setCopy] = useState<Record<string, string>>(initialCopy);
  const [actor, setActor] = useState<AuthenticatedActor | null>(null);
  const [actorLoading, setActorLoading] = useState(true);

  useEffect(() => {
    setTheme(initialTheme);
    setCopy(initialCopy);
  }, [initialTheme, initialCopy]);

  const refreshActor = useCallback(async () => {
    setActorLoading(true);
    try {
      const next = await fetchCurrentActor(tenant.slug);
      setActor(next);
      return next;
    } finally {
      setActorLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    const isPreviewFrame =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('preview') === '1';

    if (!isPreviewFrame) {
      refreshActor();
      return;
    }

    setActorLoading(false);

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as ThemePreviewMessage | undefined;
      if (
        !payload ||
        payload.type !== 'OPENLMS_THEME_PREVIEW' ||
        !payload.theme
      ) {
        return;
      }

      setTheme(payload.theme);
      setCopy(resolveTenantCopy(payload.theme.copy));

      const styleEl = document.getElementById('openlms-theme');
      if (styleEl) {
        styleEl.textContent = compileThemeToCss(payload.theme);
      }

      const fontUrl = getGoogleFontsStylesheetUrl(payload.theme.typography);
      if (fontUrl) {
        let linkEl = document.getElementById(
          'openlms-preview-fonts',
        ) as HTMLLinkElement | null;
        if (!linkEl) {
          linkEl = document.createElement('link');
          linkEl.id = 'openlms-preview-fonts';
          linkEl.rel = 'stylesheet';
          document.head.appendChild(linkEl);
        }
        if (linkEl.href !== fontUrl) {
          linkEl.href = fontUrl;
        }
      }

      if (payload.previewMode === 'dark') {
        document.documentElement.classList.add('dark');
      } else if (payload.previewMode === 'light') {
        document.documentElement.classList.remove('dark');
      }
    };

    window.addEventListener('message', handleMessage);
    window.parent?.postMessage(
      { type: 'OPENLMS_PREVIEW_READY' },
      window.location.origin,
    );

    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [refreshActor]);

  return (
    <TenantContext.Provider
      value={{
        tenant,
        theme,
        copy,
        basePath,
        actor,
        actorLoading,
        isStudioAdmin: canAccessStudio(actor),
        refreshActor,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenantContext(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenantContext must be used inside TenantProvider');
  }
  return ctx;
}

export function useTenantCopy() {
  const { copy } = useTenantContext();
  return {
    copy,
    t: (key: string, fallback?: string) => copy[key] ?? fallback ?? key,
  };
}
