import { AuthenticatedActor, TenantRole } from '@openlms/types';
import { buildTenantClientHeaders } from './tenant-client';

const STUDIO_ALLOWED_ROLES = new Set<string>([
  TenantRole.TENANT_OWNER,
  TenantRole.TENANT_ADMIN,
  TenantRole.INSTRUCTOR,
  TenantRole.REVIEWER,
]);

export function canAccessStudio(
  actor: AuthenticatedActor | null | undefined,
): boolean {
  if (!actor) return false;
  if (actor.isSuperAdmin) return true;
  return Array.isArray(actor.roles)
    ? actor.roles.some((role) => STUDIO_ALLOWED_ROLES.has(role))
    : false;
}

export function getPostAuthRedirectPath(
  roles: string[] | undefined,
  isSuperAdmin?: boolean,
): string {
  if (isSuperAdmin) return '/studio';
  if (Array.isArray(roles) && roles.some((r) => STUDIO_ALLOWED_ROLES.has(r))) {
    return '/studio';
  }
  return '/my-learning';
}

export function sanitizeInternalRedirectPath(
  rawNext: string | null | undefined,
): string | null {
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed === '/login' || trimmed.startsWith('/login?')) return null;
  if (trimmed === '/register' || trimmed.startsWith('/register?')) return null;
  return trimmed;
}

export async function fetchCurrentActor(
  tenantSlug?: string,
): Promise<AuthenticatedActor | null> {
  try {
    const res = await fetch('/api/v1/auth/me', {
      credentials: 'include',
      headers: buildTenantClientHeaders(tenantSlug),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.actor as AuthenticatedActor) ?? null;
  } catch {
    return null;
  }
}

export async function logoutSession(tenantSlug?: string): Promise<void> {
  await fetch('/api/v1/auth/logout', {
    credentials: 'include',
    headers: buildTenantClientHeaders(tenantSlug),
  }).catch(() => undefined);
}
