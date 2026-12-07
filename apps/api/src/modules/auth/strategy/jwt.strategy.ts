import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, Logger } from '@nestjs/common';
import { jwtConstants } from './constant';
import { UserService } from 'src/modules/user/service/user.service';
import { RolePermissions } from 'src/modules/common/rbac/rbac';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly usersService: UserService,
    private configService: ConfigService,
  ) {
    const extractJwtFromCookie = (req) => {
      let token = null;
      if (req && req.cookies) {
        token = req.cookies['access_token'];
      }
      const bearerToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
      if (bearerToken) {
        token = bearerToken;
        return token;
      }
      return token;
    };

    super({
      //   jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      jwtFromRequest: extractJwtFromCookie,
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_SECRET_KEY'),
    });
  }

  async validate(payload: any) {
    // ✅ Option 2 (safer): fetch from DB for updated role/status
    Logger.log(`Validating JWT for email: ${payload.email}`);
    const user = await this.usersService.getUser({ email: payload.email });
    const permissions = user.roles.flatMap((r) => RolePermissions[r] || []);
    if (!user) return null;

    return {
      id: user._id,
      email: user.email,
      roles: user.roles,
      permissions: permissions,
      user_id: user.user_id,
    };
  }
}
