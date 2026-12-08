import {
  GetObjectCommand,
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import fs from 'fs-extra';
import path from 'path';
import sharp from 'sharp';
import uniqid from 'uniqid';
import {
  SignedDownloadUrlParams,
  SignedUploadUrlParams,
  StorageAdapter,
  UploadBufferParams,
} from './interface/StorageAdapter';

function sanitizeFileName(fileName: string): string {
  const parsed = path.parse(path.basename(fileName));
  const cleanName = parsed.name.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60);
  const cleanExt = parsed.ext.replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
  return `${cleanName || 'file'}-${uniqid()}${cleanExt}`;
}

function normalizeStorageKey(key: string): string {
  const normalized = path.posix.normalize(key).replace(/^\/+/, '');
  if (!normalized || normalized.startsWith('..') || normalized.includes('/../')) {
    throw new BadRequestException('Invalid storage key');
  }
  return normalized;
}

@Injectable()
export class LocalStorageService implements StorageAdapter {
  constructor(private readonly configService?: ConfigService) {}

  private getRootDir(): string {
    return path.resolve(
      process.cwd(),
      this.configService?.get<string>('LOCAL_UPLOAD_PATH') || 'uploads',
    );
  }

  private getSigningSecret(): string {
    return (
      this.configService?.get<string>('JWT_SECRET_KEY') ||
      'default_jwt_secret_key'
    );
  }

  buildTenantKey(tenantId: string, folder: string, fileName: string): string {
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '') || 'assets';
    return normalizeStorageKey(
      `tenants/${tenantId}/${safeFolder}/${sanitizeFileName(fileName)}`,
    );
  }

  signKey(key: string, expiresAtUnix: number): string {
    return createHmac('sha256', this.getSigningSecret())
      .update(`${normalizeStorageKey(key)}:${expiresAtUnix}`)
      .digest('hex');
  }

  verifySignedKey(key: string, expiresAtUnix: number, signature: string): boolean {
    if (!Number.isFinite(expiresAtUnix) || Date.now() / 1000 > expiresAtUnix) {
      return false;
    }
    const expected = this.signKey(key, expiresAtUnix);
    const sigBuf = Buffer.from(signature || '', 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return false;
    return timingSafeEqual(sigBuf, expBuf);
  }

  resolveLocalFilePath(key: string): string {
    const rootDir = this.getRootDir();
    const safeKey = normalizeStorageKey(key);
    const resolved = path.resolve(rootDir, safeKey);
    if (!resolved.startsWith(rootDir + path.sep) && resolved !== rootDir) {
      throw new BadRequestException('Invalid storage path');
    }
    return resolved;
  }

  async readLocalFile(key: string): Promise<Buffer> {
    const target = this.resolveLocalFilePath(key);
    const exists = await fs.pathExists(target);
    if (!exists) {
      throw new NotFoundException('Asset file not found');
    }
    return fs.readFile(target);
  }

  async getSignedUploadUrl(params: SignedUploadUrlParams) {
    const safeKey = normalizeStorageKey(params.key);
    const expires = Math.floor(Date.now() / 1000) + (params.expiresInSeconds ?? 900);
    const sig = this.signKey(safeKey, expires);
    return {
      uploadUrl: `/api/v1/storage/local/upload?key=${encodeURIComponent(safeKey)}&expires=${expires}&sig=${sig}`,
      key: safeKey,
      method: 'PUT' as const,
    };
  }

  async getSignedDownloadUrl(params: SignedDownloadUrlParams): Promise<string> {
    const safeKey = normalizeStorageKey(params.key);
    const expires = Math.floor(Date.now() / 1000) + (params.expiresInSeconds ?? 900);
    const sig = this.signKey(safeKey, expires);
    return `/api/v1/storage/local/file?key=${encodeURIComponent(safeKey)}&expires=${expires}&sig=${sig}`;
  }

  async uploadBuffer(params: UploadBufferParams) {
    const safeKey = normalizeStorageKey(params.key);
    const destination = this.resolveLocalFilePath(safeKey);
    await fs.ensureDir(path.dirname(destination));

    if (params.optimizeImage && params.contentType.startsWith('image/')) {
      const optimized = await sharp(params.buffer).webp({ quality: 85 }).toBuffer();
      await fs.writeFile(destination, optimized);
    } else {
      await fs.writeFile(destination, params.buffer);
    }

    const url = await this.getSignedDownloadUrl({
      key: safeKey,
      expiresInSeconds: 3600,
    });
    return { key: safeKey, url };
  }

  async deleteFile(key: string): Promise<void> {
    const destination = this.resolveLocalFilePath(key);
    await fs.remove(destination);
  }
}

@Injectable()
export class S3StorageService implements StorageAdapter {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService) {
    const endpoint = this.configService.get<string>('S3_ENDPOINT');
    this.bucket =
      this.configService.get<string>('AWS.AWS_BUCKET_NAME') ||
      this.configService.get<string>('AWS_BUCKET_NAME') ||
      '';
    this.s3 = new S3Client({
      region:
        this.configService.get<string>('AWS.AWS_REGION') ||
        this.configService.get<string>('AWS_REGION') ||
        'auto',
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    });
  }

  buildTenantKey(tenantId: string, folder: string, fileName: string): string {
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '') || 'assets';
    return normalizeStorageKey(
      `tenants/${tenantId}/${safeFolder}/${sanitizeFileName(fileName)}`,
    );
  }

  async getSignedUploadUrl(params: SignedUploadUrlParams) {
    const safeKey = normalizeStorageKey(params.key);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: safeKey,
      ContentType: params.contentType,
    });
    const uploadUrl = await getSignedUrl(this.s3, command, {
      expiresIn: params.expiresInSeconds ?? 900,
    });
    return {
      uploadUrl,
      key: safeKey,
      method: 'PUT' as const,
    };
  }

  async getSignedDownloadUrl(params: SignedDownloadUrlParams): Promise<string> {
    const safeKey = normalizeStorageKey(params.key);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: safeKey,
    });
    return getSignedUrl(this.s3, command, {
      expiresIn: params.expiresInSeconds ?? 900,
    });
  }

  async uploadBuffer(params: UploadBufferParams) {
    const safeKey = normalizeStorageKey(params.key);
    const body =
      params.optimizeImage && params.contentType.startsWith('image/')
        ? await sharp(params.buffer).webp({ quality: 85 }).toBuffer()
        : params.buffer;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
        Body: body,
        ContentType: params.contentType,
      }),
    );

    const url = await this.getSignedDownloadUrl({
      key: safeKey,
      expiresInSeconds: 3600,
    });
    return { key: safeKey, url };
  }

  async deleteFile(key: string): Promise<void> {
    const safeKey = normalizeStorageKey(key);
    await this.s3.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    );
  }
}
