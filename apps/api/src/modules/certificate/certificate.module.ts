import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CourseModule } from 'src/modules/course/course.module';
import { EnrollmentModule } from 'src/modules/enrollment/enrollment.module';
import { IntegrationModule } from 'src/modules/integration/integration.module';
import { NotificationModule } from 'src/modules/notification/notification.module';
import { StorageModule } from 'src/modules/storage/storage.module';
import { TenantModule } from 'src/modules/tenant/tenant.module';
import { ThemeModule } from 'src/modules/theme/theme.module';
import { UserModule } from 'src/modules/user/user.module';
import { CertificateController } from './certificate.controller';
import { CertificateService } from './certificate.service';
import { CertificatePdfGenerator } from './pdf/certificate-pdf.generator';
import { CertificateRepository } from './repository/certificate.repository';
import { Certificate, CertificateSchema } from './schemas/certificate.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Certificate.name, schema: CertificateSchema },
    ]),
    forwardRef(() => CourseModule),
    forwardRef(() => EnrollmentModule),
    forwardRef(() => IntegrationModule),
    UserModule,
    TenantModule,
    ThemeModule,
    StorageModule,
    NotificationModule,
  ],
  controllers: [CertificateController],
  providers: [
    CertificatePdfGenerator,
    CertificateRepository,
    CertificateService,
  ],
  exports: [CertificateService, CertificateRepository],
})
export class CertificateModule {}
