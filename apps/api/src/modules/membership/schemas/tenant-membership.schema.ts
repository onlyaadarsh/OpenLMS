import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { MembershipStatus, TenantRole } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type TenantMembershipDocument = HydratedDocument<TenantMembership>;

@Schema({ timestamps: true, collection: 'tenant_memberships' })
export class TenantMembership {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'UserSchema', required: true, index: true })
  user_id: Types.ObjectId;

  @Prop({
    type: [String],
    enum: Object.values(TenantRole),
    default: [TenantRole.LEARNER],
  })
  roles: TenantRole[];

  @Prop({
    type: String,
    enum: Object.values(MembershipStatus),
    default: MembershipStatus.ACTIVE,
  })
  status: MembershipStatus;

  @Prop({
    type: {
      headline: { type: String },
      bio: { type: String },
      customFields: { type: Object, default: {} },
    },
    default: {},
  })
  profile: {
    headline?: string;
    bio?: string;
    customFields?: Record<string, unknown>;
  };

  @Prop({ type: Date, default: () => new Date() })
  joined_at: Date;
}

export const TenantMembershipSchema =
  SchemaFactory.createForClass(TenantMembership);

TenantMembershipSchema.plugin(tenantScopePlugin);
TenantMembershipSchema.index({ tenant_id: 1, user_id: 1 }, { unique: true });
