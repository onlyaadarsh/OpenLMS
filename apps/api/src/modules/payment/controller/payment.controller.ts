import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  AuthenticatedActor,
  CreateCheckoutInput,
  CreateCheckoutInputSchema,
  CreateCouponInput,
  CreateCouponInputSchema,
  ManualOrderResolutionInput,
  ManualOrderResolutionSchema,
  Permission,
  TestGatewayInput,
  TestGatewayInputSchema,
  UpdatePaymentGatewayConfigInput,
  UpdatePaymentGatewayConfigSchema,
  VerifyPaymentInput,
  VerifyPaymentInputSchema,
} from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { PaymentGatewayRegistry } from '../adapters/payment-gateway.registry';
import { PaymentCheckoutService } from '../service/payment-checkout.service';
import { PaymentConfigService } from '../service/payment-config.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentController {
  constructor(
    private readonly paymentConfigService: PaymentConfigService,
    private readonly paymentCheckoutService: PaymentCheckoutService,
    private readonly registry: PaymentGatewayRegistry,
    private readonly requestContext: RequestContext,
    private readonly configService: ConfigService,
  ) {}

  @Get('descriptors')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  listDescriptors() {
    return this.registry.listDescriptors();
  }

  @Get('config')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  getConfig() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentConfigService.getAdminConfig(tenantId);
  }

  @Put('config')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  upsertConfig(
    @Body(new ZodValidationPipe(UpdatePaymentGatewayConfigSchema))
    body: UpdatePaymentGatewayConfigInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentConfigService.upsertConfig(tenantId, body);
  }

  @Post('config/test')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  testGatewayConnection(
    @Body(new ZodValidationPipe(TestGatewayInputSchema))
    body: TestGatewayInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentConfigService.testGatewayConnection(
      tenantId,
      body.provider,
      body.mode,
    );
  }

  @Get('coupons')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  listCoupons() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentCheckoutService.listCoupons(tenantId);
  }

  @Post('coupons')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  createCoupon(
    @Body(new ZodValidationPipe(CreateCouponInputSchema))
    body: CreateCouponInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentCheckoutService.createCoupon(tenantId, body);
  }

  @Delete('coupons/:couponId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  deleteCoupon(@Param('couponId') couponId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentCheckoutService.deleteCoupon(tenantId, couponId);
  }

  @Get('orders')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.PAYMENT_CONFIGURE)
  listTenantOrders() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentCheckoutService.listTenantOrders(tenantId);
  }

  @Get('orders/my')
  @UseGuards(JwtAuthGuard, TenantGuard)
  listMyOrders(@CurrentActor() actor: AuthenticatedActor) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentCheckoutService.listMyOrders(tenantId, actor.userId);
  }

  @Post('orders/:orderId/resolve')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.ENROLLMENT_MANAGE)
  resolveManualOrder(
    @Param('orderId') orderId: string,
    @Body(new ZodValidationPipe(ManualOrderResolutionSchema))
    body: ManualOrderResolutionInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentCheckoutService.resolveManualOrder(
      tenantId,
      orderId,
      body,
    );
  }

  @Get('checkout-options')
  @UseGuards(TenantGuard)
  getCheckoutOptions(@Query('currency') currency?: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentConfigService.getPublicCheckoutOptions(
      tenantId,
      currency,
    );
  }

  @Post('checkout')
  @UseGuards(JwtAuthGuard, TenantGuard)
  createCheckout(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(CreateCheckoutInputSchema))
    body: CreateCheckoutInput,
    @Req() req: Request,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    const proto =
      (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol;
    const apiHost = req.get('host') || 'localhost:4000';
    const tenantHost = req.headers['x-tenant-host'] as string | undefined;
    const siteOrigin = tenantHost
      ? `${proto}://${tenantHost}`
      : this.configService.get<string>('CLIENT_PAGE') || 'http://localhost:3000';

    return this.paymentCheckoutService.createCheckout(
      tenantId,
      actor.userId,
      actor.email,
      body,
      {
        siteOrigin,
        apiOrigin: `${proto}://${apiHost}`,
      },
    );
  }

  @Post('verify')
  @UseGuards(JwtAuthGuard, TenantGuard)
  verifyCheckout(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(VerifyPaymentInputSchema))
    body: VerifyPaymentInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.paymentCheckoutService.verifyCheckout(
      tenantId,
      actor.userId,
      body,
    );
  }
}
