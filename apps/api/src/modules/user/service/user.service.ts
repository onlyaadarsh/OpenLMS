import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isValidObjectId, Schema } from 'mongoose';
import { AccessType } from 'src/types/course/CourseType';
import { CreateUserDto } from '../dto/createUser.dto';
import { UserRepository } from '../repository/user.repository';
import { Wallet, WalletDocument } from '../schema/wallet.schema';

@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly logger: Logger,
  ) {}

  async createWallet(userId: string): Promise<Wallet> {
    const existingWallet = await this.userRepository.findWalletByUserId(userId);
    if (existingWallet) {
      throw new BadRequestException('Wallet already exists');
    }
    return this.userRepository.createWallet(userId);
  }

  async getWallet(userId: string): Promise<WalletDocument> {
    const wallet = await this.userRepository.findWalletByUserId(userId);
    if (!wallet) {
      throw new NotFoundException('Wallet not found');
    }
    return wallet;
  }

  async getUserByEmail({ email }: { email: string }) {
    const userDetails = await this.userRepository.findByEmailLean(email);
    if (!userDetails) {
      return null;
    }

    return {
      id: userDetails._id,
      email: userDetails.email,
      full_name: userDetails.first_name + ' ' + userDetails.last_name,
      first_name: userDetails.first_name,
      last_name: userDetails.last_name,
      user_id: userDetails.user_id,
      status: userDetails.status,
      roles: userDetails.roles,
    };
  }

  async getUser({ email }: { email: string }) {
    return this.userRepository.findByEmailWithPassword(email);
  }

  async getUserById({ userId }: { userId: string }) {
    return this.userRepository.findByUserIdWithPassword(userId);
  }

  async createUser({ userDetails }: { userDetails: CreateUserDto }) {
    try {
      await this.userRepository.createUser(userDetails as Record<string, any>);
      return {
        error: false,
        data: {
          message: 'User created successful',
          success: true,
        },
      };
    } catch (error: any) {
      this.logger.error(error.message, error, 'UserService');
      throw new HttpException('Invalid Details', HttpStatus.BAD_REQUEST);
    }
  }

  async storeToken(userId: string, token: string) {
    try {
      const user = await this.userRepository.findByUserId(userId);
      if (!user) {
        throw new BadGatewayException('invalid user id');
      }

      const session = {
        token,
        created_at: new Date(),
        expired_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
      };

      user.session.push(session);
      await this.userRepository.saveUser(user);
    } catch (error: any) {
      this.logger.error(error.message, error, 'UserService');
    }
  }

  async storeResetToken(userId: string, resetToken: string) {
    try {
      const user = await this.userRepository.findByUserId(userId);
      if (!user) {
        throw new BadGatewayException('invalid user id');
      }

      user.reset_token = resetToken;
      await this.userRepository.saveUser(user);
    } catch (error: any) {
      this.logger.error(error.message, error, 'UserService');
    }
  }

  async addCourse(userId: string, courseId: string, chapterId: string) {
    try {
      if (!userId || !courseId) {
        throw new BadRequestException('something went wrong');
      }
      const user = await this.userRepository.findByUserId(userId);
      if (!user) {
        throw new BadGatewayException('invalid user id');
      }

      void AccessType;
      return true;
    } catch (error: any) {
      this.logger.error(error.message, error, 'UserService');
      return false;
    }
  }

  async hasPurchasedCourse(userId: string, _courseId: string): Promise<boolean> {
    const user = await this.userRepository.findByUserId(userId);
    return Boolean(user && false);
  }

  async hasPurchasedChapter(
    userId: string,
    _courseId: string,
    _chapterId: string,
  ) {
    const user = await this.userRepository.findByUserId(userId);
    if (!user) return false;
    return false;
  }

  async validateCourseAccess(userId: string, courseId: string): Promise<void> {
    const hasAccess = await this.hasPurchasedCourse(userId, courseId);
    if (!hasAccess) {
      throw new ForbiddenException('Access to this course is not allowed');
    }
  }

  async validateChapterAccess(
    userId: string,
    courseId: string,
    chapterId: string,
  ): Promise<void> {
    const hasAccess = await this.hasPurchasedChapter(
      userId,
      courseId,
      chapterId,
    );
    if (!hasAccess) {
      throw new ForbiddenException('Access to this chapter is not allowed');
    }
  }

  async getPurchasedCourse(userId: Schema.Types.ObjectId) {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('Invalid User ID format');
    }
    return this.userRepository.findById(String(userId));
  }
}
