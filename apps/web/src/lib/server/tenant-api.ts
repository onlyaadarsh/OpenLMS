import type {
  PublicCertificateVerification,
  ResolvedTenantContext,
  ThemeConfig,
} from '@openlms/types';

export interface PublicThemeBundle {
  theme: ThemeConfig;
  css: string;
  variables: {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  googleFontsUrl: string | null;
  copy: Record<string, string>;
}

export interface PublicCourseItem {
  _id: string;
  slug: string;
  title: string;
  subtitle?: string;
  description: string;
  category: string;
  tags: string[];
  level: string;
  language: string;
  thumbnail_url?: string;
  access_type: string;
  price: number;
  currency: string;
  total_enrollments: number;
  total_lessons: number;
}

export interface PublicCatalogResponse {
  items: PublicCourseItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PublicCourseDetail {
  course: PublicCourseItem & {
    promo_video_url?: string;
    certificate_enabled?: boolean;
  };
  modules: Array<{
    _id: string;
    title: string;
    description: string;
    sequence: number;
    status: string;
    is_free_preview: boolean;
    lessons: Array<{
      _id: string;
      title: string;
      sequence: number;
      type: string;
      duration_seconds: number;
      is_preview: boolean;
      is_mandatory: boolean;
    }>;
  }>;
}

export function getInternalApiBaseUrl(): string {
  return (
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:4000'
  ).replace(/\/$/, '');
}

export function buildTenantRequestHeaders(
  tenantParam: string,
): Record<string, string> {
  const decoded = decodeURIComponent(tenantParam).trim().toLowerCase();
  if (decoded.includes('.')) {
    return { 'x-tenant-host': decoded };
  }
  return { 'x-tenant-slug': decoded };
}

export async function fetchResolvedTenant(
  tenantParam: string,
): Promise<ResolvedTenantContext | null> {
  const decoded = decodeURIComponent(tenantParam).trim().toLowerCase();
  const baseUrl = getInternalApiBaseUrl();
  const queryParam = decoded.includes('.')
    ? `host=${encodeURIComponent(decoded)}`
    : `slug=${encodeURIComponent(decoded)}`;

  try {
    const res = await fetch(`${baseUrl}/api/v1/tenants/resolve?${queryParam}`, {
      next: {
        revalidate: 30,
        tags: [`tenant:${decoded}`],
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as ResolvedTenantContext;
  } catch {
    return null;
  }
}

export async function fetchPublicThemeBundle(
  tenantParam: string,
  locale = 'en',
): Promise<PublicThemeBundle | null> {
  const decoded = decodeURIComponent(tenantParam).trim().toLowerCase();
  const baseUrl = getInternalApiBaseUrl();
  try {
    const res = await fetch(
      `${baseUrl}/api/v1/themes/public?locale=${encodeURIComponent(locale)}`,
      {
        headers: buildTenantRequestHeaders(tenantParam),
        next: {
          revalidate: 30,
          tags: [`tenant:${decoded}`, `tenant-theme:${decoded}`],
        },
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicThemeBundle;
  } catch {
    return null;
  }
}

export async function fetchPublicCatalog(
  tenantParam: string,
  filters?: {
    category?: string;
    search?: string;
    accessType?: string;
    page?: number;
    limit?: number;
  },
): Promise<PublicCatalogResponse> {
  const decoded = decodeURIComponent(tenantParam).trim().toLowerCase();
  const baseUrl = getInternalApiBaseUrl();
  const params = new URLSearchParams();
  if (filters?.category) params.set('category', filters.category);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.accessType) params.set('accessType', filters.accessType);
  if (filters?.page) params.set('page', String(filters.page));
  if (filters?.limit) params.set('limit', String(filters.limit));

  try {
    const res = await fetch(
      `${baseUrl}/api/v1/courses?${params.toString()}`,
      {
        headers: buildTenantRequestHeaders(tenantParam),
        next: {
          revalidate: 30,
          tags: [`tenant:${decoded}`, `tenant-catalog:${decoded}`],
        },
      },
    );
    if (!res.ok) {
      return {
        items: [],
        pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
      };
    }
    return (await res.json()) as PublicCatalogResponse;
  } catch {
    return {
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
    };
  }
}

export async function fetchPublicCourseDetail(
  tenantParam: string,
  slug: string,
): Promise<PublicCourseDetail | null> {
  const decoded = decodeURIComponent(tenantParam).trim().toLowerCase();
  const baseUrl = getInternalApiBaseUrl();
  try {
    const res = await fetch(
      `${baseUrl}/api/v1/courses/${encodeURIComponent(slug)}`,
      {
        headers: buildTenantRequestHeaders(tenantParam),
        next: {
          revalidate: 30,
          tags: [`tenant:${decoded}`, `tenant-catalog:${decoded}`],
        },
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicCourseDetail;
  } catch {
    return null;
  }
}

export async function fetchPublicCertificateVerification(
  credentialId: string,
): Promise<PublicCertificateVerification | null> {
  const baseUrl = getInternalApiBaseUrl();
  try {
    const res = await fetch(
      `${baseUrl}/api/v1/certificates/verify/${encodeURIComponent(credentialId)}`,
      { cache: 'no-store' },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicCertificateVerification;
  } catch {
    return null;
  }
}
