import { BadRequestException } from '@nestjs/common';
import type { GatewayCredentialField } from '@openlms/types';
import { CredentialEncryptionService } from './credential-encryption.service';
import { assertSafeGatewayUrl } from './ssrf-guard';

describe('Payment CredentialEncryptionService & SSRF Guard', () => {
  it('encrypts and decrypts credentials with AES-256-GCM and masks secrets on display', () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = 'test-master-secret-32-bytes-key!';
    const service = new CredentialEncryptionService();

    const encrypted = service.encryptRecord({
      merchantId: 'MERCHANT_001',
      secretKey: 'sk_live_super_secret_4242',
    });

    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain('sk_live_super_secret_4242');

    const decrypted = service.decryptRecord(encrypted);
    expect(decrypted).toEqual({
      merchantId: 'MERCHANT_001',
      secretKey: 'sk_live_super_secret_4242',
    });

    const schema: GatewayCredentialField[] = [
      { key: 'merchantId', label: 'Merchant ID', type: 'text', required: true },
      { key: 'secretKey', label: 'Secret Key', type: 'secret', required: true },
    ];

    const masked = service.maskCredentialsForDisplay(decrypted, schema);
    expect(masked).toEqual({
      merchantId: 'MERCHANT_001',
      secretKey: '••••4242',
    });
    expect(service.isMaskedValue(masked.secretKey)).toBe(true);
  });

  it('enforces HTTPS-only SSRF guardrails with dev-only localhost exception', () => {
    expect(
      assertSafeGatewayUrl('https://epay.bank.example/checkout', false).origin,
    ).toBe('https://epay.bank.example');

    expect(() =>
      assertSafeGatewayUrl('http://epay.bank.example/checkout', true),
    ).toThrow(BadRequestException);

    expect(() =>
      assertSafeGatewayUrl('https://169.254.169.254/latest/meta-data', true),
    ).toThrow(BadRequestException);

    expect(() =>
      assertSafeGatewayUrl('https://10.0.0.5/internal', true),
    ).toThrow(BadRequestException);

    expect(() =>
      assertSafeGatewayUrl('http://localhost:8080/epay', false),
    ).toThrow(BadRequestException);

    expect(
      assertSafeGatewayUrl('http://localhost:8080/epay', true).origin,
    ).toBe('http://localhost:8080');
  });
});
