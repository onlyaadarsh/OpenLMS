import {
  BadRequestException,
  Headers,
  Injectable,
  NotFoundException,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcrypt';
import exp from 'constants';
import { logger } from 'src/logger/logger.winston';
import { UserService } from 'src/modules/user/service/user.service';
import { jwtConstants } from '../strategy/constant';

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private readonly userService: UserService,
    private readonly configService: ConfigService,
  ) {}

  async login(email: string, password: string) {
    try {
      const user = await this.userService.getUser({ email });
      if (!user) {
        throw new NotFoundException('User not found');
      }

      const passwordMatch = await compare(password, user.password);
      if (!passwordMatch) {
        throw new BadRequestException('Invalid email or password');
      }

      const payload = {
        id: user._id,
        email: user.email,
        sub: user.user_id,
        roles: user.roles,
      };
      const token = await this.signedPayload(payload);
      await this.userService.storeToken(user.user_id, token);

      return {
        success: true,
        message: 'Login successful',
        access_token: token,
      };
    } catch (error) {
      logger.error('Login Error:', error);
      throw error;
    }
  }

  async refreshToken(email: string) {
    const user = await this.userService.getUser({ email });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const newToken = await this.signedPayload({
      email: user.email,
      sub: user.id,
    });
    await this.userService.storeToken(user.user_id, newToken);

    return {
      success: true,
      message: 'Token refreshed successfully',
      access_token: newToken,
    };
  }

  async resetPassword(email: string) {
    const user = await this.userService.getUser({ email });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Here you would typically generate a password reset token and send it via email. (generate token and send email logic not implemented)
    const resetToken = this.jwtService.sign({ email }, { expiresIn: '1h' });
    await this.userService.storeResetToken(user.id, resetToken);
    // Send email logic would go here.

    // For simplicity, we'll just return a success message.

    return {
      success: true,
      message: 'Password reset link has been sent to your email address',
    };
  }

  async confirmResetPassword(token: string, newPassword: string) {
    try {
      const decoded = this.jwtService.verify(token);
      const email = decoded.email;

      const user = await this.userService.getUser({ email });
      if (!user || user.reset_token !== token) {
        throw new UnauthorizedException('Invalid or expired reset token');
      }

      // Update the user's password (hashing logic not implemented here)
      user.password = newPassword; // In real implementation, hash the password before saving
      user.reset_token = null; // Clear the reset token
      await user.save();

      return {
        success: true,
        message: 'Password has been reset successfully',
      };
    } catch (error) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }
  }

  async signedPayload(payload: any) {
    const secretKeysss = this.configService.get('JWT_SECRET_KEY');
    return this.jwtService.sign(payload, {
      secret: secretKeysss,
      expiresIn: this.configService.get('JWT_EXPIRATION_TIME'),
    });
  }

  // All This method in local
  async validateUser(email: string, password: string) {
    const user = await this.userService.getUser({ email });

    if (user && user.password) {
      const passwordMatch = await compare(password, user.password);
      if (passwordMatch) {
        return user;
      } else {
        throw new BadRequestException('Invalid Email or password');
      }
    }
    throw new BadRequestException('Invalid Email or password');
  }
}
