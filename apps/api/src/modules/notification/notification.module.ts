import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { StorageModule } from 'src/modules/storage/storage.module';
import { TenantModule } from 'src/modules/tenant/tenant.module';
import { ThemeModule } from 'src/modules/theme/theme.module';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { NotificationRepository } from './repository/notification.repository';
import { EmailLog, EmailLogSchema } from './schemas/email-log.schema';
import {
  TenantEmailConfig,
  TenantEmailConfigSchema,
} from './schemas/tenant-email-config.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EmailLog.name, schema: EmailLogSchema },
      { name: TenantEmailConfig.name, schema: TenantEmailConfigSchema },
    ]),
    ThemeModule,
    StorageModule,
    forwardRef(() => TenantModule),
  ],
  controllers: [NotificationController],
  providers: [
    CredentialEncryptionService,
    NotificationRepository,
    NotificationService,
  ],
  exports: [NotificationService, NotificationRepository],
})
export class NotificationModule {}
