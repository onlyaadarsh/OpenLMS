export enum Status {
  CREATED = 'created',
  FAILED = 'failed',
}

export enum UserType {
  STUDENT = 'student',
  FREE = 'free',
  PRO = 'pro',
}

export enum AccountType {
  PREMIUM = 'premium',
  FREE = 'free',
}

export enum BadgeType {
  BIGENER = 'bigener',
  INTERMEDIATED = 'intermediated',
  PRO = 'pro',
}

export enum AuthProvider {
  GOOGLE = 'google',
  GITHUB = 'github',
  LOCAL = 'local',
}

export interface BaseUser {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  password?: string;
}

export interface GoogleUser extends BaseUser {
  provider: AuthProvider;
  providerId: string;
  profilePicture: string;
  accessToken?: string;
  refreshToken?: string;
  emailVerified: boolean;
  verified: boolean;
}
