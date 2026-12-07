import mongoose from 'mongoose';

export type User = {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  provider: string;
  _id: mongoose.ObjectId;
  isActive: boolean;
  accountType: string;
  iat: number;
  exp: number;
};
