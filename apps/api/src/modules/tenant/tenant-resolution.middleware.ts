import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { RequestContext } from '../common/context/requestContext';
import { TenantService } from './tenant.service';

@Injectable()
export class TenantResolutionMiddleware implements NestMiddleware {
  constructor(
    private readonly tenantService: TenantService,
    private readonly requestContext: RequestContext,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction) {
    try {
      const headerTenantId = req.headers['x-tenant-id'] as string | undefined;
      const headerTenantSlug = req.headers['x-tenant-slug'] as
        | string
        | undefined;
      const headerHost =
        (req.headers['x-tenant-host'] as string | undefined) ||
        (req.headers['x-forwarded-host'] as string | undefined) ||
        req.headers.host;

      let resolved = null;

      if (headerTenantId) {
        resolved = await this.tenantService.resolveById(headerTenantId);
      } else if (headerTenantSlug) {
        resolved = await this.tenantService.resolveBySlug(headerTenantSlug);
      } else if (headerHost) {
        resolved = await this.tenantService.resolveByHost(headerHost);
      }

      if (resolved) {
        this.requestContext.set('tenantId', resolved.tenantId);
        this.requestContext.set('tenantSlug', resolved.slug);
        this.requestContext.set('host', resolved.host);
        (req as any).tenant = resolved;
      }
    } catch {
      // Non-blocking: routes requiring a tenant enforce it via TenantGuard
    }

    next();
  }
}
