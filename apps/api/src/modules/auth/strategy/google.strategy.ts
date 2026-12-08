import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { VerifyCallback, Strategy } from 'passport-google-oauth2';
import { AuthProvider } from 'src/types/auth/userEnum.types';
import { GoogleUser } from 'src/types/auth/userType';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(configService: ConfigService) {
    super({
      clientID:
        configService.get<string>('google.GOOGLE_CLIENT_ID') ||
        'google-oauth-disabled',
      clientSecret:
        configService.get<string>('google.GOOGLE_CLIENT_SECRET') ||
        'google-oauth-disabled',
      callbackURL:
        configService.get<string>('google.GOOGLE_REDIRECT_URI') ||
        'http://localhost:4000/api/v1/auth/google/redirect',
      scope: ['profile', 'email'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: any,
    done: VerifyCallback,
  ): Promise<any> {
    const { id, name, emails, photos, email_verified, verified, displayName } =
      profile;

    const user: GoogleUser = {
      provider: AuthProvider.GOOGLE,
      providerId: id,
      email: emails[0].value,
      firstName: name.givenName,
      lastName: name.familyName,
      fullName: displayName,
      profilePicture: photos[0].value,
      emailVerified: email_verified,
      verified: verified,
    };

    done(null, user);
  }
}
