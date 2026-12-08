import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  override handleRequest<TUser = any>(_err: any, user: any): TUser {
    return (user || null) as TUser;
  }
}

@Injectable()
export class GoogleOauthGuard extends AuthGuard('google') {}

@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {}

@Injectable()
export class LocalAdminAuthGuard extends AuthGuard('admin-local') {}
