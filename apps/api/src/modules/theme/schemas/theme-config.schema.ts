import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  BrandingConfig,
  CatalogConfig,
  CertificateTemplateConfig,
  ColorTokenSet,
  ComponentVariants,
  DefaultColorMode,
  EmailThemeConfig,
  LandingBlock,
  NavigationConfig,
  PlayerConfig,
  ShapeConfig,
  ThemeModePolicy,
  ThemeStatus,
  TypographyConfig,
} from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type ThemeConfigDocument = HydratedDocument<ThemeConfigRecord>;

@Schema({ timestamps: true, collection: 'theme_configs' })
export class ThemeConfigRecord {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, default: 'default' })
  presetId: string;

  @Prop({ type: Number, required: true, default: 1 })
  version: number;

  @Prop({
    type: String,
    enum: Object.values(ThemeStatus),
    default: ThemeStatus.DRAFT,
  })
  status: ThemeStatus;

  @Prop({ type: Object, required: true })
  branding: BrandingConfig;

  @Prop({
    type: String,
    enum: Object.values(ThemeModePolicy),
    default: ThemeModePolicy.USER_TOGGLE,
  })
  modePolicy: ThemeModePolicy;

  @Prop({
    type: String,
    enum: Object.values(DefaultColorMode),
    default: DefaultColorMode.LIGHT,
  })
  defaultMode: DefaultColorMode;

  @Prop({ type: Object, required: true })
  colors: {
    light: ColorTokenSet;
    dark: ColorTokenSet;
  };

  @Prop({ type: Object, required: true })
  typography: TypographyConfig;

  @Prop({ type: Object, required: true })
  shape: ShapeConfig;

  @Prop({ type: Object, required: true })
  components: ComponentVariants;

  @Prop({ type: Object, required: true })
  navigation: NavigationConfig;

  @Prop({ type: Object, required: true })
  pages: {
    home: LandingBlock[];
    catalog: CatalogConfig;
    player: PlayerConfig;
  };

  @Prop({ type: Object, default: {} })
  copy: Record<string, Record<string, string>>;

  @Prop({ type: Object })
  emailTheme?: EmailThemeConfig;

  @Prop({ type: Object })
  certificateTemplate?: CertificateTemplateConfig;

  @Prop({ type: Date })
  publishedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'UserSchema' })
  publishedBy?: Types.ObjectId;
}

export const ThemeConfigSchema =
  SchemaFactory.createForClass(ThemeConfigRecord);

ThemeConfigSchema.plugin(tenantScopePlugin);
ThemeConfigSchema.index({ tenant_id: 1, status: 1, version: -1 });
