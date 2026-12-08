import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PaymentCheckoutService } from '../service/payment-checkout.service';

@ApiTags('Payment Webhooks')
@Controller('webhooks/payments')
export class PaymentWebhookController {
  constructor(private readonly paymentCheckoutService: PaymentCheckoutService) {}

  @Post(':tenantId/:provider')
  @HttpCode(200)
  handlePostWebhook(
    @Param('tenantId') tenantId: string,
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    const payload =
      req.body && typeof req.body === 'object'
        ? (req.body as Record<string, unknown>)
        : {};
    const rawBody =
      req.rawBody && Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : Buffer.from(JSON.stringify(payload));

    return this.paymentCheckoutService.handleWebhook(
      tenantId,
      provider,
      rawBody,
      payload,
      headers,
    );
  }

  @Get(':tenantId/:provider')
  @HttpCode(200)
  handleGetCallback(
    @Param('tenantId') tenantId: string,
    @Param('provider') provider: string,
    @Req() req: Request,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    const payload = (req.query || {}) as Record<string, unknown>;
    const rawBody = Buffer.from(JSON.stringify(payload));
    return this.paymentCheckoutService.handleWebhook(
      tenantId,
      provider,
      rawBody,
      payload,
      headers,
    );
  }
}
