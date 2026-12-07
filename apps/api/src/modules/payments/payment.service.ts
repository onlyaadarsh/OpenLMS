// src/payment/payment.service.ts
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Wallet } from '../user/schema/wallet.schema';
import { Order, OrderDocument } from './schemas/order.schema';
import Razorpay from 'razorpay';
import * as crypto from 'crypto';
import { PaymentStatus } from 'src/types/payment/paymentType';
import { ConfigService } from '@nestjs/config';
import { VerifyPaymentDto } from './dto/verifyPayment.dto';
import { CreateCourseDto } from './dto/createOrder.dto';
import { UserService } from '../user/service/user.service';

@Injectable()
export class PaymentService {
  private razorpay: any;

  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    private readonly userService: UserService,
    private readonly configService: ConfigService,
    private readonly logger: Logger,
  ) {
    const RAZORPAY_KEY_ID = this.configService.get('payment.RAZORPAY_KEY_ID');

    const RAZORPAY_KEY_SECRET = this.configService.get(
      'payment.RAZORPAY_KEY_SECRET',
    );

    this.razorpay = new Razorpay({
      key_id: RAZORPAY_KEY_ID,
      key_secret: RAZORPAY_KEY_SECRET,
    });
  }

  async createRazorpayOrder(
    userId: string,
    course: CreateCourseDto,
  ): Promise<Order> {
    try {
      const options = {
        amount: course.amount * 100, // amount in the smallest currency unit
        currency: 'INR',
        receipt: `receipt_${Date.now()}`,
      };

      const order = await this.razorpay.orders.create(options);

      console.log('order', order);
      const loadWallet = !course.courseId && !course.chapterId;

      console.log('loadWall', loadWallet);

      const newOrder = new this.orderModel({
        userId,
        ...order,
        ...course,
        wallet: loadWallet,
      });

      newOrder.save();
      return order;
    } catch (error) {
      throw new BadRequestException('something went wrong Order not proceed');
    }
  }

  async verifyRazorpayPayment(paymentDetails: VerifyPaymentDto) {
    try {
      const RAZORPAY_KEY_SECRET = this.configService.get(
        'payment.RAZORPAY_KEY_SECRET',
      );

      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
        paymentDetails;

      const order = await this.orderModel.findOne({
        id: razorpay_order_id,
      });

      if (!order) {
        throw new NotFoundException('Order not found');
      }

      const generated_signature = crypto
        .createHmac('sha256', RAZORPAY_KEY_SECRET)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      if (generated_signature !== razorpay_signature) {
        order.status = PaymentStatus.FAILED;
        await order.save();
        throw new BadRequestException('Invalid payment verification');
      }

      console.log('payment', paymentDetails);

      order.status = PaymentStatus.PAID;
      order.paymentId = razorpay_payment_id;
      order.signature = razorpay_signature;

      await order.save();

      if (order.wallet) {
        await this.addFunds(order.userId, order.amount);
        return true;
      }
      const accessGranted = await this.userService.addCourse(
        order.userId,
        order.courseId,
        order.chapterId,
      );
      if (accessGranted) {
        return {
          data: {
            accessGranted,
          },
          success: true,
          error: false,
        };
      }
      throw new BadRequestException('something went wrong');
    } catch (error) {
      this.logger.error(error.message, error, 'payment');
      throw new InternalServerErrorException(
        'something went wrong payment failed',
      );
    }
  }

  private async addFunds(userId: string, amount: number): Promise<Wallet> {
    const wallet = await this.userService.getWallet(userId);
    wallet.balance += amount;
    const walletDe = await wallet.save();
    return walletDe;
  }

  async deductFunds(userId: string, amount: number): Promise<Wallet> {
    const wallet = await this.userService.getWallet(userId);
    if (wallet.balance < amount) {
      throw new BadRequestException('Insufficient funds');
    }
    wallet.balance -= amount;
    return wallet.save();
  }
}
