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
import { CreateUserDto } from '../dto/createUser.dto';
import { InjectModel } from '@nestjs/mongoose';
import { UserSchema, UserDocument } from '../schema/userSchema';
import { isValidObjectId, Model, Schema } from 'mongoose';
import { Wallet, WalletDocument } from '../schema/wallet.schema';
import { AccessType } from 'src/types/course/CourseType';

@Injectable()
export class UserService {
  constructor(
    @InjectModel(UserSchema.name)
    private readonly user: Model<UserDocument>,
    private logger: Logger,
    @InjectModel(Wallet.name) private walletModel: Model<WalletDocument>,
  ) {
    //
  }

  async createWallet(userId: string): Promise<Wallet> {
    const existingWallet = await this.walletModel.findOne({ userId });
    if (existingWallet) {
      throw new BadRequestException('Wallet already exists');
    }
    const wallet = new this.walletModel({ userId });
    return wallet.save();
  }

  async getWallet(userId: string): Promise<WalletDocument> {
    const wallet = await this.walletModel.findOne({ userId });
    if (!wallet) {
      throw new NotFoundException('Wallet not found');
    }
    return wallet;
  }

  async getUserByEmail({ email }: { email: string }) {
    try {
      const userDetails = await this.user.findOne({ email });

      if (!userDetails) {
        return null;
      }
      const user = {
        id: userDetails._id,
        email: userDetails.email,
        full_name: userDetails.first_name + ' ' + userDetails.last_name,
        first_name: userDetails.first_name,
        last_name: userDetails.last_name,
        user_id: userDetails.user_id,
        status: userDetails.status,
        roles: userDetails.roles,
      };
      return user;
    } catch (error) {
      throw error;
    }
  }

  async getUser({ email }: { email: string }) {
    const user = await this.user.findOne({ email: email }).select('+password');
    return user;
  }
  async getUserById({ userId }: { userId: string }) {
    const user = await this.user
      .findOne({ user_id: userId })
      .select('+password');
    return user;
  }

  async createUser({ userDetails }: { userDetails: CreateUserDto }) {
    try {
      await this.user.create(userDetails);
      return {
        error: false,
        data: {
          message: 'User created successful',
          success: true,
        },
      };
    } catch (error) {
      this.logger.error(error.message, error, 'UserService');
      throw new HttpException('Invalid Details', HttpStatus.BAD_REQUEST);
    }
  }
  async storeToken(userId: string, token: string) {
    try {
      const user = await this.user.findOne({ user_id: userId });
      if (!user) {
        throw new BadGatewayException('invalid user id');
      }

      const session = {
        token: token,
        created_at: new Date(),
        expired_at: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours expiry
      };

      user.session.push(session);
      await user.save();
    } catch (error) {
      this.logger.error(error.message, error, 'UserService');
    }
  }
  async storeResetToken(userId: string, resetToken: string) {
    try {
      const user = await this.user.findOne({ userId });
      if (!user) {
        throw new BadGatewayException('invalid user id');
      }

      user.reset_token = resetToken;
      await user.save();
    } catch (error) {
      this.logger.error(error.message, error, 'UserService');
    }
  }

  async addCourse(userId: string, courseId: string, chapterId: string) {
    try {
      if (!userId || !courseId) {
        throw new BadRequestException('something went wrong');
      }
      const user = await this.user.findOne({ userId });

      if (!user) {
        throw new BadGatewayException('invalid user id');
      }

      const courseAccess = {
        access: true,
        type: chapterId ? AccessType.CHAPTER : AccessType.COURSE,
        courseId: courseId,
        chapterId: chapterId,
      };

      // user.courses.push(courseAccess);

      return true;
    } catch (error) {
      this.logger.error(error.message, error, 'UserService');
      return false;
    }
  }

  async hasPurchasedCourse(userId: string, courseId: string): Promise<boolean> {
    const user = await this.user.findOne({ userId: userId });
    if (!user) return false;

    // const course = user.courses.find((course) => (course.courseId = courseId));

    // if (course.access) {
    //   return course.type === AccessType.COURSE ? true : false;
    // }
    // return false;
  }

  async hasPurchasedChapter(
    userId: string,
    courseId: string,
    chapterId: string,
  ) {
    const user = await this.user.findOne({ userId: userId });
    if (!user) return false;

    // const course = user.courses.find((course) => (course.courseId = courseId));

    // if (course.access) {
    //   return course.type === AccessType.CHAPTER ? true : false;
    // }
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
    console.log('usr', userId);

    if (!isValidObjectId(userId)) {
      throw new BadRequestException('Invalid User ID format');
    }

    const course = await this.user.findOne({ _id: userId });
    // return course.courses;
  }
}
