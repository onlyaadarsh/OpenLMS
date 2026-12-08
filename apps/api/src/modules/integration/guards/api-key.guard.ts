import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeyScope } from '@openlms/types';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { ApiKeyService } from '../service/api-key.service';

export const API_KEY_SCOPES_KEY = 'openlms:api_key_scopes';

export const RequireApiKeyScopes = (...scopes: ApiKeyScope[]) =>
  SetMetadata(API_KEY_SCOPES_KEY, scopes);

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly apiKeyService: ApiKeyService,
    private readonly requestContext: RequestContext,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const headerKey =
      request.headers?.['x-api-key'] ||
      this.extractBearerKey(request.headers?.authorization);

    const requiredScopes =
      this.reflector.getAllAndOverride<ApiKeyScope[]>(API_KEY_SCOPES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || [];

    const verified = await this.apiKeyService.verifyKey(
      String(headerKey || ''),
      requiredScopes,
    );

    request.headlessApiKey = verified;
    this.requestContext.set('tenantId', verified.tenantId);
    return true;
  }

  private extractBearerKey(authHeader?: string): string | undefined {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
    const token = authHeader.slice(7).trim();
    return token.startsWith('olms_') ? token : undefined;
  }
}
