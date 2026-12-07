// src/payment/payment.controller.ts
import { Controller, Post, Body, Get, UseGuards, Param } from '@nestjs/common';
import { PaymentService } from './payment.service';
import { JwtAuthGuard } from '../auth/strategy/authGard';
import { VerifyPaymentDto } from './dto/verifyPayment.dto';
import { ApiTags } from '@nestjs/swagger';
import { CreateCourseDto } from './dto/createOrder.dto';
import { UserIdValidationPipe } from 'src/validation/userIdValidation.pipe';

@ApiTags('Payment')
@Controller('payment')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @UseGuards(JwtAuthGuard)
  @Post('createOrder/:userId')
  async createOrder(
    @Param('userId', UserIdValidationPipe) userId: string,
    @Body()
    courseDetails: CreateCourseDto,
  ) {
    return this.paymentService.createRazorpayOrder(userId, courseDetails);
  }

  @UseGuards(JwtAuthGuard)
  @Post('verifyPayment')
  async verifyPayment(@Body() paymentDetails: VerifyPaymentDto) {
    return this.paymentService.verifyRazorpayPayment(paymentDetails);
  }
}
