import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { UserDocument, UserSchema } from '../schema/userSchema';
import { Wallet, WalletDocument } from '../schema/wallet.schema';

@Injectable()
export class UserRepository {
  constructor(
    @InjectModel(UserSchema.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Wallet.name)
    private readonly walletModel: Model<WalletDocument>,
  ) {}

  async findByEmailLean(email: string): Promise<Record<string, any> | null> {
    return this.userModel
      .findOne({ email: email.trim().toLowerCase() })
      .lean();
  }

  async findByEmailWithPassword(email: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ email: email.trim().toLowerCase() })
      .select('+password');
  }

  async findByUserIdWithPassword(userId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ user_id: userId }).select('+password');
  }

  async findByUserId(userId: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ user_id: userId });
  }

  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id);
  }

  async findByIdLean(id: string): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.userModel.findById(id).lean();
  }

  async updateEntitledPlan(
    userId: string,
    plan: string,
    expiresAt?: Date,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) return;
    await this.userModel.updateOne(
      { _id: new Types.ObjectId(userId) },
      {
        $set: {
          entitled_plan: plan,
          ...(expiresAt ? { entitled_plan_expires_at: expiresAt } : {}),
        },
      },
    );
  }

  async createUser(data: Record<string, any>): Promise<UserDocument> {
    return this.userModel.create(data);
  }

  async saveUser(user: UserDocument): Promise<UserDocument> {
    return user.save();
  }

  async setResetTokenHash(
    userId: Types.ObjectId | string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.userModel.updateOne(
      { _id: new Types.ObjectId(String(userId)) },
      {
        $set: {
          reset_token_hash: tokenHash,
          reset_token_expires_at: expiresAt,
          reset_token: undefined,
        },
      },
    );
  }

  async findByResetTokenHash(tokenHash: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({
        reset_token_hash: tokenHash,
        reset_token_expires_at: { $gt: new Date() },
        status: 'ACTIVE',
        is_deleted: false,
      })
      .select('+password +reset_token_hash +reset_token_expires_at');
  }

  async updatePasswordAndClearReset(
    user: UserDocument,
    newPassword: string,
  ): Promise<UserDocument> {
    user.password = newPassword;
    user.reset_token_hash = undefined;
    user.reset_token_expires_at = undefined;
    user.reset_token = undefined;
    user.session = [];
    return user.save();
  }

  async updateUserProfile(
    userObjectId: string,
    fields: {
      first_name: string;
      last_name: string;
      mobile_number?: string;
      profile_picture_url?: string;
    },
  ): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(
      userObjectId,
      {
        $set: {
          first_name: fields.first_name,
          last_name: fields.last_name,
          mobile_number: fields.mobile_number,
          profile_picture_url: fields.profile_picture_url,
        },
      },
      { new: true },
    );
  }

  async findWalletByUserId(userId: string): Promise<WalletDocument | null> {
    return this.walletModel.findOne({ userId });
  }

  async createWallet(userId: string): Promise<WalletDocument> {
    return this.walletModel.create({ userId });
  }
}
