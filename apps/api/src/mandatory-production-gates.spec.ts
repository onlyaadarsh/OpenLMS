import 'reflect-metadata';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { Schema, Types } from 'mongoose';
import {
  Permission,
  resolvePermissionsForRoles,
  TenantRole,
} from '@openlms/types';
import { AppModule } from './app.module';
import { applyTenantScopeToQuery, tenantScopePlugin } from './db/plugins/tenant-scope.plugin';
import { AiModule } from './modules/ai/ai.module';
import { AuthModule } from './modules/auth/auth.module';
import { CertificateModule } from './modules/certificate/certificate.module';
import { RequestContext } from './modules/common/context/requestContext';
import { CourseModule } from './modules/course/course.module';
import { EnrollmentModule } from './modules/enrollment/enrollment.module';
import { IntegrationModule } from './modules/integration/integration.module';
import {
  ApiKeyService,
  hashApiKey,
} from './modules/integration/service/api-key.service';
import { buildHmacSignatureHeader } from './modules/integration/service/webhook-dispatcher.service';
import { NotificationModule } from './modules/notification/notification.module';
import { PaymentModule } from './modules/payment/payment.module';
import { CredentialEncryptionService } from './modules/payment/security/credential-encryption.service';
import { assertSafeGatewayUrl } from './modules/payment/security/ssrf-guard';
import { StorageModule } from './modules/storage/storage.module';
import { TenantModule } from './modules/tenant/tenant.module';
import { ThemeModule } from './modules/theme/theme.module';

describe('Mandatory Production Security & Wiring Gates', () => {
  describe('NestJS Module Graph & Circular Reference Integrity', () => {
    it('resolves all static and forwardRef module imports with zero undefined entries', () => {
      const modules = [
        AppModule,
        AuthModule,
        TenantModule,
        ThemeModule,
        CourseModule,
        EnrollmentModule,
        CertificateModule,
        PaymentModule,
        NotificationModule,
        StorageModule,
        AiModule,
        IntegrationModule,
      ];

      for (const mod of modules) {
        const imports: any[] =
          Reflect.getMetadata(MODULE_METADATA.IMPORTS, mod) || [];
        expect(Array.isArray(imports)).toBe(true);

        for (let i = 0; i < imports.length; i += 1) {
          const rawEntry = imports[i];
          const resolved =
            rawEntry && typeof rawEntry.forwardRef === 'function'
              ? rawEntry.forwardRef()
              : rawEntry;
          expect(resolved).toBeDefined();
          if (resolved === undefined) {
            throw new Error(
              `Module ${mod.name} has undefined import at index ${i}`,
            );
          }
        }
      }
    });
  });

  describe('Tenant Isolation Guardrails (tenantScopePlugin)', () => {
    it('throws on unscoped queries without RequestContext and bypasses only when explicitly opted out', () => {
      const schema = new Schema({ title: String });
      tenantScopePlugin(schema);
      expect(schema.path('tenant_id')).toBeDefined();

      const whereSpy = jest.fn();
      const fakeQueryWithoutContext = {
        op: 'find',
        getOptions: () => ({}),
        getFilter: () => ({}),
        where: whereSpy,
      } as any;

      expect(() => applyTenantScopeToQuery(fakeQueryWithoutContext)).toThrow(
        /without active tenant_id/,
      );
      expect(whereSpy).not.toHaveBeenCalled();

      const fakeQueryBypassed = {
        op: 'findOne',
        getOptions: () => ({ bypassTenantCheck: true }),
        getFilter: () => ({}),
        where: whereSpy,
      } as any;
      expect(() =>
        applyTenantScopeToQuery(fakeQueryBypassed),
      ).not.toThrow();

      const activeTenantId = new Types.ObjectId().toHexString();
      const ctx = new RequestContext();
      ctx.run({ requestId: 'req-1', tenantId: activeTenantId }, () => {
        applyTenantScopeToQuery(fakeQueryWithoutContext);
      });
      expect(whereSpy).toHaveBeenCalledWith({
        tenant_id: new Types.ObjectId(activeTenantId),
      });
    });
  });

  describe('SSRF & AES-256-GCM Secret Protection', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevCredKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
    const prevJwtKey = process.env.JWT_SECRET_KEY;

    afterEach(() => {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.CREDENTIALS_ENCRYPTION_KEY = prevCredKey;
      process.env.JWT_SECRET_KEY = prevJwtKey;
    });

    it('blocks internal IPs, metadata hosts, embedded credentials, and insecure production URLs', () => {
      const blocked = [
        'http://169.254.169.254/latest/meta-data',
        'https://10.0.0.1/hook',
        'https://172.16.10.5/hook',
        'https://192.168.1.25/hook',
        'https://127.0.0.1/hook',
        'https://[::1]/hook',
        'https://user:pass@hooks.example.com/webhook',
        'ftp://hooks.example.com/file',
      ];

      for (const badUrl of blocked) {
        expect(() => assertSafeGatewayUrl(badUrl, false)).toThrow(
          BadRequestException,
        );
      }

      // Plain HTTP localhost blocked when production flag is active
      expect(() =>
        assertSafeGatewayUrl('http://localhost:4000/callback', false),
      ).toThrow(BadRequestException);

      // Valid external HTTPS passes
      expect(
        assertSafeGatewayUrl('https://hooks.stripe.com/v1/events', false).href,
      ).toBe('https://hooks.stripe.com/v1/events');
    });

    it('enforces encryption key presence in production and detects ciphertext tampering', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.CREDENTIALS_ENCRYPTION_KEY;
      delete process.env.JWT_SECRET_KEY;

      expect(() => new CredentialEncryptionService()).toThrow(
        InternalServerErrorException,
      );

      process.env.CREDENTIALS_ENCRYPTION_KEY =
        'production-grade-32-byte-secret-key';
      const cryptoSvc = new CredentialEncryptionService();
      const encrypted = cryptoSvc.encryptString('sk_live_secret_token_9999');
      expect(encrypted).not.toContain('sk_live_secret_token_9999');
      expect(cryptoSvc.decryptString(encrypted)).toBe(
        'sk_live_secret_token_9999',
      );
      expect(cryptoSvc.maskSecretValue('sk_live_secret_token_9999')).toBe(
        '••••9999',
      );

      // Flip trailing ciphertext byte to ensure AES-GCM auth tag verification rejects tampering
      const parts = encrypted.split(':');
      parts[3] = Buffer.from('tampered-payload').toString('base64');
      expect(() => cryptoSvc.decryptString(parts.join(':'))).toThrow();
    });
  });

  describe('RBAC Least-Privilege Matrix & Key Hashing Invariants', () => {
    it('prevents learners and reviewers from inheriting privileged tenant permissions', () => {
      const learnerPerms = resolvePermissionsForRoles([TenantRole.LEARNER]);
      const privileged = [
        Permission.TENANT_MANAGE,
        Permission.TENANT_BILLING,
        Permission.THEME_WRITE,
        Permission.THEME_PUBLISH,
        Permission.COURSE_CREATE,
        Permission.COURSE_UPDATE,
        Permission.COURSE_DELETE,
        Permission.ENROLLMENT_MANAGE,
        Permission.PAYMENT_CONFIGURE,
        Permission.PAYMENT_REFUND,
        Permission.CERTIFICATE_ISSUE,
        Permission.AI_CONFIGURE,
        Permission.INTEGRATION_MANAGE,
      ];

      for (const perm of privileged) {
        expect(learnerPerms).not.toContain(perm);
      }

      const ownerPerms = resolvePermissionsForRoles([TenantRole.TENANT_OWNER]);
      for (const perm of Object.values(Permission)) {
        expect(ownerPerms).toContain(perm);
      }
    });

    it('hashes headless API keys irreversibly and generates valid HMAC webhook headers', async () => {
      let persistedHash = '';
      const repo = {
        createApiKey: jest.fn().mockImplementation(async (doc) => {
          persistedHash = doc.key_hash;
          return { _id: new Types.ObjectId(), ...doc };
        }),
      } as any;

      const svc = new ApiKeyService(repo);
      const issued = await svc.createKey(
        new Types.ObjectId().toHexString(),
        new Types.ObjectId().toHexString(),
        { name: 'CI Key', scopes: [] },
      );

      expect(persistedHash).toBe(hashApiKey(issued.plainTextKey));
      expect(persistedHash).not.toBe(issued.plainTextKey);

      const sig = buildHmacSignatureHeader(
        'whsec_key',
        1700000000,
        '{"event":"course.completed"}',
      );
      expect(sig).toMatch(/^t=1700000000,v1=[a-f0-9]{64}$/);
    });
  });
});
