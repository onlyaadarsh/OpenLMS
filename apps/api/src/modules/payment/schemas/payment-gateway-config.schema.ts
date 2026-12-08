import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CheckoutSettings,
  EpayProtocolConfig,
  PaymentEnvironment,
  PaymentRoutingMode,
} from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type PaymentGatewayConfigDocument = HydratedDocument<PaymentGatewayConfig>;

export interface StoredGatewayEntry {
  provider: string;
  display_label: string;
  enabled: boolean;
  mode: PaymentEnvironment;
  priority: number;
  supported_currencies: string[];
  protocol_config?: EpayProtocolConfig;
  encrypted_credentials_test?: string;
  encrypted_credentials_live?: string;
  webhook_secret_encrypted?: string;
}

@Schema({ timestamps: true, collection: 'payment_gateway_configs' })
export class PaymentGatewayConfig {
  @Prop({
    type: Types.ObjectId,
    ref: 'Tenant',
    required: true,
    unique: true,
    index: true,
  })
  tenant_id: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(PaymentRoutingMode),
    default: PaymentRoutingMode.LEARNER_CHOICE,
  })
  routing_mode: PaymentRoutingMode;

  @Prop({ type: String, default: 'USD', uppercase: true, trim: true })
  default_currency: string;

  @Prop({
    type: Object,
    default: () => ({
      collectBillingAddress: false,
      collectTaxId: false,
      invoicePrefix: 'INV',
      taxRatePercent: 0,
    }),
  })
  checkout_settings: CheckoutSettings;

  @Prop({ type: [Object], default: [] })
  gateways: StoredGatewayEntry[];
}

export const PaymentGatewayConfigSchema =
  SchemaFactory.createForClass(PaymentGatewayConfig);

PaymentGatewayConfigSchema.plugin(tenantScopePlugin);
