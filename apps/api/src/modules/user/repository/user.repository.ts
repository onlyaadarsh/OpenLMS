import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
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

  async createUser(data: Record<string, any>): Promise<UserDocument> {
    return this.userModel.create(data);
  }

  async saveUser(user: UserDocument): Promise<UserDocument> {
    return user.save();
  }

  async findWalletByUserId(userId: string): Promise<WalletDocument | null> {
    return this.walletModel.findOne({ userId });
  }

  async createWallet(userId: string): Promise<WalletDocument> {
    return this.walletModel.create({ userId });
  }
}
