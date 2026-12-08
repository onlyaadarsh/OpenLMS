import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { EnrollmentStatus } from '@openlms/types';
import { createDefaultThemeConfig } from '@openlms/theme';
import { CacheService } from 'src/modules/cache/cache.service';
import { CertificateService } from './certificate.service';
import { CertificatePdfGenerator } from './pdf/certificate-pdf.generator';

describe('CertificateService & CertificatePdfGenerator', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();
  const courseId = new Types.ObjectId().toHexString();
  const enrollmentId = new Types.ObjectId();

  let cacheService: CacheService;
  const pdfGenerator = new CertificatePdfGenerator();

  beforeEach(async () => {
    cacheService = new CacheService();
    await cacheService.onModuleInit();
  });

  it('generates valid binary PDF and verification QR SVG', async () => {
    const pdfBuffer = await pdfGenerator.generatePdfBuffer({
      credentialId: 'OLMS-TEST-99',
      recipientName: 'Ada Lovelace',
      courseTitle: 'Executive Strategy',
      academyName: 'Acme Academy',
      issuedAt: new Date('2026-12-08T00:00:00Z'),
      verifyUrl: 'https://acme.openlms.io/verify/OLMS-TEST-99',
      primaryColor: '221 83% 53%',
      template: {
        orientation: 'landscape',
        title: 'Certificate of Excellence',
        subtitle: 'Presented to',
        signatoryName: 'Grace Hopper',
        signatoryTitle: 'Dean',
        showQrVerification: true,
      },
    });

    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdfBuffer.length).toBeGreaterThan(1000);

    const qrSvg = await pdfGenerator.generateQrSvg(
      'https://acme.openlms.io/verify/OLMS-TEST-99',
    );
    expect(qrSvg).toContain('<svg');
  });

  it('requires completed enrollment, issues idempotently, caches verify, and supports revocation', async () => {
    let enrollmentStatus = EnrollmentStatus.ACTIVE;
    let storedCert: any = null;

    const certRepoMock: any = {
      findByEnrollment: jest.fn(async () => storedCert),
      createCertificate: jest.fn(async (payload: any) => {
        storedCert = { _id: new Types.ObjectId(), ...payload };
        return storedCert;
      }),
      findByCredentialIdPublic: jest.fn(async () => storedCert),
      findByCredentialIdInTenant: jest.fn(async () => storedCert),
      saveCertificate: jest.fn(async (doc: any) => {
        storedCert = doc;
        return doc;
      }),
    };

    const courseRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: new Types.ObjectId(courseId),
        title: 'Executive Strategy',
        certificate_enabled: true,
      })),
    };

    const enrollmentRepoMock: any = {
      findEnrollmentLean: jest.fn(async () => ({
        _id: enrollmentId,
        status: enrollmentStatus,
      })),
    };

    const userRepoMock: any = {
      findById: jest.fn(async () => ({
        _id: new Types.ObjectId(userId),
        email: 'ada@example.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
      })),
    };

    const tenantRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: new Types.ObjectId(tenantId),
        name: 'Acme Academy',
        slug: 'acme',
      })),
      findDomainsByTenantLean: jest.fn(async () => [
        { host: 'learn.acme.com', is_primary: true },
      ]),
    };

    const themeServiceMock: any = {
      getPublishedTheme: jest.fn(async () => ({
        theme: createDefaultThemeConfig('Acme Academy'),
        copy: {},
      })),
    };

    const storageMock: any = {
      buildTenantKey: jest.fn(
        (tId: string, folder: string, name: string) =>
          `tenants/${tId}/${folder}/${name}`,
      ),
      uploadBuffer: jest.fn(async ({ key }: any) => ({
        key,
        url: `https://cdn.example.com/${key}`,
      })),
    };

    const notificationMock: any = {
      sendCertificateEarnedEmail: jest.fn(async () => ({})),
    };

    const service = new CertificateService(
      certRepoMock,
      courseRepoMock,
      enrollmentRepoMock,
      userRepoMock,
      tenantRepoMock,
      themeServiceMock,
      pdfGenerator,
      cacheService,
      storageMock,
      notificationMock,
    );

    await expect(
      service.issueForCompletedEnrollment(tenantId, userId, courseId),
    ).rejects.toThrow(BadRequestException);

    enrollmentStatus = EnrollmentStatus.COMPLETED;
    const issued = await service.issueForCompletedEnrollment(
      tenantId,
      userId,
      courseId,
    );

    expect(issued.recipientName).toBe('Ada Lovelace');
    expect(issued.credentialId).toMatch(/^OLMS-/);
    expect(storageMock.uploadBuffer).toHaveBeenCalledTimes(1);
    expect(notificationMock.sendCertificateEarnedEmail).toHaveBeenCalledTimes(1);

    // Idempotent second call reuses existing certificate without re-generating
    const repeat = await service.issueForCompletedEnrollment(
      tenantId,
      userId,
      courseId,
    );
    expect(repeat.credentialId).toBe(issued.credentialId);
    expect(certRepoMock.createCertificate).toHaveBeenCalledTimes(1);

    // Public verify hits DB once then cache on repeat
    const verified1 = await service.verifyPublicCredential(issued.credentialId);
    const verified2 = await service.verifyPublicCredential(issued.credentialId);
    expect(verified1.revoked).toBe(false);
    expect(verified2.academyName).toBe('Acme Academy');
    expect(certRepoMock.findByCredentialIdPublic).toHaveBeenCalledTimes(1);

    // Revoke invalidates verification cache cleanly
    await service.revokeCertificate(
      tenantId,
      issued.credentialId,
      'Issued in error',
    );
    const afterRevoke = await service.verifyPublicCredential(issued.credentialId);
    expect(afterRevoke.revoked).toBe(true);
    expect(afterRevoke.revokedReason).toBe('Issued in error');
  });
});
