import { registerAs } from '@nestjs/config';

export const paymentConfig = registerAs('payment', () => ({
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
}));
