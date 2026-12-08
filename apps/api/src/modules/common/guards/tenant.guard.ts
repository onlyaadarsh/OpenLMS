import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { RequestContext } from '../context/requestContext';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly requestContext: RequestContext) {}

  canActivate(context: ExecutionContext): boolean {
    const tenantId = this.requestContext.get('tenantId');
    if (!tenantId) {
      throw new BadRequestException(
        'Active tenant context is required for this endpoint (provide x-tenant-host, x-tenant-slug, or x-tenant-id)',
      );
    }

    const request = context.switchToHttp().getRequest();
    request.tenantId = tenantId;
    request.tenantSlug = this.requestContext.get('tenantSlug');
    return true;
  }
}
