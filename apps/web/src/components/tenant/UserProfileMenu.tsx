'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  LayoutDashboard,
  LogIn,
  LogOut,
  ShieldCheck,
  User,
  UserCircle2,
  UserPlus,
} from 'lucide-react';
import { TenantRole } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { logoutSession } from '@/lib/client/auth-session';
import { withBasePath } from '@/lib/client/tenant-client';

function formatRoleSummary(
  isSuperAdmin: boolean,
  roles: TenantRole[] = [],
): string {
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
  return unique.length > 0 ? unique.join(' · ') : 'Member';
}

export function UserProfileMenu() {
  const router = useRouter();
  const { tenant, basePath, actor, isStudioAdmin, refreshActor } =
    useTenantContext();

  const handleLogout = async () => {
    await logoutSession(tenant.slug);
    await refreshActor();
    router.push(withBasePath(basePath, '/'));
    router.refresh();
  };

  const fullName = actor
    ? [actor.firstName, actor.lastName].filter(Boolean).join(' ').trim() ||
      actor.email
    : '';
  const initial = fullName ? fullName.charAt(0).toUpperCase() : '';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={actor ? `Account menu for ${fullName}` : 'Account menu'}
          title={actor ? fullName : 'Account'}
          className="rounded-full"
        >
          {actor?.profilePictureUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={actor.profilePictureUrl}
              alt={fullName}
              className="h-7 w-7 rounded-full border border-border object-cover"
            />
          ) : actor && initial ? (
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
              {initial}
            </span>
          ) : (
            <User className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64">
        {actor ? (
          <>
            <DropdownMenuLabel className="space-y-1 font-normal">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-foreground">
                  {fullName}
                </p>
                <Badge variant="secondary" className="shrink-0 text-[10px]">
                  <ShieldCheck className="mr-1 h-2.5 w-2.5" />
                  {formatRoleSummary(actor.isSuperAdmin, actor.roles)}
                </Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {actor.email}
              </p>
            </DropdownMenuLabel>

            <DropdownMenuSeparator />

            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href={withBasePath(basePath, '/profile')}>
                <UserCircle2 className="h-4 w-4" />
                <span>Profile</span>
              </Link>
            </DropdownMenuItem>

            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href={withBasePath(basePath, '/my-learning')}>
                <BookOpen className="h-4 w-4" />
                <span>My Learning</span>
              </Link>
            </DropdownMenuItem>

            {isStudioAdmin ? (
              <DropdownMenuItem asChild className="cursor-pointer">
                <Link href={withBasePath(basePath, '/studio')}>
                  <LayoutDashboard className="h-4 w-4" />
                  <span>Admin Studio</span>
                </Link>
              </DropdownMenuItem>
            ) : null}

            <DropdownMenuSeparator />

            <DropdownMenuItem
              onClick={handleLogout}
              className="cursor-pointer text-destructive focus:text-destructive"
            >
              <LogOut className="h-4 w-4" />
              <span>Log out</span>
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Guest Account
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href={withBasePath(basePath, '/login')}>
                <LogIn className="h-4 w-4" />
                <span>Sign In</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href={withBasePath(basePath, '/register')}>
                <UserPlus className="h-4 w-4" />
                <span>Create Account</span>
              </Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
