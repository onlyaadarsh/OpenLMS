import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  AccountType,
  BadgeType,
  UserType,
} from 'src/types/auth/userEnum.types';

export type UserDocument = HydratedDocument<User>;

@Schema()
export class User {
  @Prop({
    unique: true,
    min: 4,
    max: 20,
    trim: true,
    required: true,
  })
  userId: string;

  @Prop({
    min: 3,
    max: 30,
    required: true,
  })
  firstName: string;

  @Prop({
    min: 3,
    max: 30,
    required: true,
  })
  lastName: string;

  @Prop({
    max: 30,
    required: true,
  })
  email: string;

  @Prop({
    required: true,
  })
  password: string;

  @Prop()
  status: string;

  @Prop({
    default: true,
  })
  isActive: boolean;

  @Prop({
    enum: UserType,
  })
  userType: string;

  @Prop()
  profilePicture: string;

  @Prop()
  profileName: string;

  @Prop({
    enum: AccountType,
  })
  accountType: string;

  @Prop({
    default: false,
  })
  socialLogin: boolean;

  @Prop()
  emailVerified: boolean;

  @Prop()
  mobileNumber: string;

  @Prop({ default: false })
  mobileVerified: boolean;

  @Prop({
    enum: BadgeType,
  })
  badges: string;

  @Prop()
  githubUrl: string;

  @Prop()
  onBoardDate: string;

  @Prop({
    default: false,
  })
  isDeleted: boolean;
}

export const userSchema = SchemaFactory.createForClass(User);
