import { Injectable, InternalServerErrorException, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import type { GatewayCredentialField } from '@openlms/types';

const MASK_PREFIX = '••••';

@Injectable()
export class CredentialEncryptionService {
  private readonly logger = new Logger(CredentialEncryptionService.name);
  private readonly encryptionKey: Buffer;

  constructor(@Optional() configService?: ConfigService) {
    const configuredSecret =
      configService?.get<string>('CREDENTIALS_ENCRYPTION_KEY') ??
      process.env.CREDENTIALS_ENCRYPTION_KEY;
    const jwtFallback =
      configService?.get<string>('JWT_SECRET_KEY') ??
      process.env.JWT_SECRET_KEY;

    const rawSecret = configuredSecret || jwtFallback;

    if (!rawSecret) {
      if (process.env.NODE_ENV === 'production') {
        throw new InternalServerErrorException(
          'CREDENTIALS_ENCRYPTION_KEY is required in production',
        );
      }
      this.logger.warn(
        'CREDENTIALS_ENCRYPTION_KEY not set — using ephemeral local development key derivation',
      );
    }

    const material = rawSecret || 'openlms-local-dev-credential-key';
    this.encryptionKey = crypto
      .createHash('sha256')
      .update(`openlms:v1:${material}`)
      .digest();
  }

  encryptString(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  decryptString(ciphertext?: string | null): string {
    if (!ciphertext) return '';
    const parts = ciphertext.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new InternalServerErrorException('Invalid encrypted payload format');
    }

    const iv = Buffer.from(parts[1], 'base64');
    const authTag = Buffer.from(parts[2], 'base64');
    const encrypted = Buffer.from(parts[3], 'base64');

    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      iv,
    );
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  encryptRecord(record: Record<string, string>): string {
    return this.encryptString(JSON.stringify(record));
  }

  decryptRecord(ciphertext?: string | null): Record<string, string> {
    if (!ciphertext) return {};
    const raw = this.decryptString(ciphertext);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, string>)
      : {};
  }

  isMaskedValue(value?: string | null): boolean {
    return typeof value === 'string' && value.startsWith(MASK_PREFIX);
  }

  maskSecretValue(secret: string): string {
    if (!secret) return '';
    if (secret.length <= 4) {
      return `${MASK_PREFIX}${secret.slice(-1)}`;
    }
    return `${MASK_PREFIX}${secret.slice(-4)}`;
  }

  maskCredentialsForDisplay(
    record: Record<string, string>,
    schema: GatewayCredentialField[],
  ): Record<string, string> {
    const secretKeys = new Set(
      schema.filter((f) => f.type === 'secret').map((f) => f.key),
    );
    const masked: Record<string, string> = {};

    for (const [key, value] of Object.entries(record)) {
      if (!value) continue;
      masked[key] = secretKeys.has(key)
        ? this.maskSecretValue(value)
        : value;
    }
    return masked;
  }
}
