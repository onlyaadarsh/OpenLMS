import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  AuthenticatedActor,
  PlatformBillingCheckoutInput,
  PlatformBillingCheckoutSchema,
} from '@openlms/types';
import {
  JwtAuthGuard,
  OptionalJwtAuthGuard,
} from 'src/modules/auth/strategy/authGard';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { PlatformBillingService } from './platform-billing.service';

@ApiTags('Platform Billing')
@Controller('platform-billing')
export class PlatformBillingController {
  constructor(
    private readonly platformBillingService: PlatformBillingService,
  ) {}

  @Get('plans')
  listPlans() {
    return this.platformBillingService.listPlans();
  }

  @Post('checkout')
  @UseGuards(OptionalJwtAuthGuard)
  createCheckout(
    @Body(new ZodValidationPipe(PlatformBillingCheckoutSchema))
    body: PlatformBillingCheckoutInput,
    @CurrentActor() actor?: AuthenticatedActor | null,
  ) {
    return this.platformBillingService.createSubscriptionCheckout(
      body,
      actor?.userId,
    );
  }

  @Post('orders/:orderId/verify')
  @UseGuards(OptionalJwtAuthGuard)
  verifyOrder(
    @Param('orderId') orderId: string,
    @Body() payload: Record<string, unknown>,
    @CurrentActor() actor?: AuthenticatedActor | null,
  ) {
    return this.platformBillingService.verifySubscriptionPayment(
      orderId,
      payload || {},
      actor?.userId,
    );
  }

  @Post('orders/:orderId/claim')
  @UseGuards(JwtAuthGuard)
  claimOrder(
    @Param('orderId') orderId: string,
    @CurrentActor() actor: AuthenticatedActor,
  ) {
    return this.platformBillingService.claimCompletedOrder(
      actor.userId,
      orderId,
    );
  }

  @Post('webhook/:provider')
  @HttpCode(200)
  handleWebhook(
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
    return this.platformBillingService.handleWebhook(
      provider,
      rawBody,
      payload,
      headers,
    );
  }
}
