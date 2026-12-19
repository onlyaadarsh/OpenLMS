import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { hash } from 'bcrypt';
import { TenantPlan } from '@openlms/types';

import { AuthProvider } from 'src/types/auth/userEnum.types';
import { Role } from 'src/modules/common/rbac/rbac';

export type UserDocument = HydratedDocument<UserSchema>;

export interface SessionType {
  token: string;
  created_at: Date;
  expired_at: Date;
}

@Schema({ timestamps: true, collection: 'users' })
export class UserSchema {
  @Prop({
    unique: true,
    trim: true,
    required: true,
    default: () => uuidv4(),
  })
  user_id: string;

  @Prop({
    min: 2,
    max: 60,
    required: true,
    trim: true,
  })
  first_name: string;

  @Prop({
    min: 1,
    max: 60,
    required: true,
    trim: true,
  })
  last_name: string;

  @Prop({
    max: 120,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  @Prop({
    required: false,
    select: 0,
  })
  password: string;

  @Prop({
    enum: {
      ACTIVE: 'ACTIVE',
      INACTIVE: 'INACTIVE',
      SUSPENDED: 'SUSPENDED',
      DELETED: 'DELETED',
      BLOCKED: 'BLOCKED',
    },
    default: 'ACTIVE',
  })
  status: string;

  @Prop()
  profile_picture_url: string;

  @Prop({
    default: false,
  })
  social_login: boolean;

  @Prop({
    default: false,
  })
  is_email_verified: boolean;

  @Prop()
  mobile_number?: string;

  @Prop({ default: false })
  is_mobile_verified: boolean;

  @Prop({
    default: false,
  })
  is_deleted: boolean;

  @Prop({ default: false })
  is_super_admin: boolean;

  @Prop()
  is_admin: boolean;

  @Prop({
    default: false,
  })
  is_creator: boolean;

  @Prop()
  last_login?: Date;

  @Prop([
    {
      token: { type: String },
      created_at: { type: Date },
      expired_at: { type: Date },
    },
  ])
  session: SessionType[];

  @Prop({
    type: [String],
    enum: Role,
    default: [Role.USER],
  })
  roles: string[];

  @Prop({ select: false })
  reset_token?: string;

  @Prop({ select: false, index: true })
  reset_token_hash?: string;

  @Prop({ select: false })
  reset_token_expires_at?: Date;

  @Prop({
    enum: AuthProvider,
    default: AuthProvider.LOCAL,
  })
  provider: string;

  @Prop({
    type: String,
    default: TenantPlan.DEMO,
    lowercase: true,
    trim: true,
  })
  entitled_plan?: string;

  @Prop({ type: Date })
  entitled_plan_expires_at?: Date;
}

export const userSchema = SchemaFactory.createForClass(UserSchema);
userSchema.pre('save', async function (next) {
  if (this.isModified('password') && this.password) {
    this.password = await hash(this.password, 10);
  }
  next();
});
