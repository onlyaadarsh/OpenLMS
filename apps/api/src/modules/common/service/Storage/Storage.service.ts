import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'crypto';
import fs from 'fs-extra';
import path from 'path';
import sharp from 'sharp';
import { pipeline } from 'stream/promises';
import uniqid from 'uniqid';
import {
  AbortMultipartUploadParams,
  CompleteMultipartUploadParams,
  InitiateMultipartUploadParams,
  ObjectMetadata,
  SignedDownloadUrlParams,
  SignedMultipartPartUrlParams,
  SignedUploadUrlParams,
  StorageAdapter,
  UploadBufferParams,
  UploadFileFromPathParams,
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

function assertValidUploadId(uploadId: string): string {
  if (!/^[a-zA-Z0-9_-]{6,80}$/.test(uploadId || '')) {
    throw new BadRequestException('Invalid multipart upload ID');
  }
  return uploadId;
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
    const safeFolder =
      folder
        .split('/')
        .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, ''))
        .filter(Boolean)
        .join('/') || 'assets';
    return normalizeStorageKey(
      `tenants/${tenantId}/${safeFolder}/${sanitizeFileName(fileName)}`,
    );
  }

  signKey(key: string, expiresAtUnix: number): string {
    return createHmac('sha256', this.getSigningSecret())
      .update(`${normalizeStorageKey(key)}:${expiresAtUnix}`)
      .digest('hex');
  }

  verifySignedKey(
    key: string,
    expiresAtUnix: number,
    signature: string,
  ): boolean {
    if (!Number.isFinite(expiresAtUnix) || Date.now() / 1000 > expiresAtUnix) {
      return false;
    }
    const expected = this.signKey(key, expiresAtUnix);
    const sigBuf = Buffer.from(signature || '', 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return false;
    return timingSafeEqual(sigBuf, expBuf);
  }

  signMultipartPart(
    key: string,
    uploadId: string,
    partNumber: number,
    expiresAtUnix: number,
  ): string {
    return createHmac('sha256', this.getSigningSecret())
      .update(
        `multipart:${normalizeStorageKey(key)}:${assertValidUploadId(uploadId)}:${partNumber}:${expiresAtUnix}`,
      )
      .digest('hex');
  }

  verifyMultipartPart(
    key: string,
    uploadId: string,
    partNumber: number,
    expiresAtUnix: number,
    signature: string,
  ): boolean {
    if (
      !Number.isFinite(expiresAtUnix) ||
      Date.now() / 1000 > expiresAtUnix ||
      !Number.isInteger(partNumber) ||
      partNumber < 1
    ) {
      return false;
    }
    const expected = this.signMultipartPart(
      key,
      uploadId,
      partNumber,
      expiresAtUnix,
    );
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

  private resolveMultipartDir(uploadId: string): string {
    const rootDir = this.getRootDir();
    const safeId = assertValidUploadId(uploadId);
    const resolved = path.resolve(rootDir, '.multipart', safeId);
    const base = path.resolve(rootDir, '.multipart');
    if (!resolved.startsWith(base + path.sep)) {
      throw new BadRequestException('Invalid multipart path');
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

  async statObject(key: string): Promise<ObjectMetadata> {
    const target = this.resolveLocalFilePath(key);
    const exists = await fs.pathExists(target);
    if (!exists) {
      throw new NotFoundException('Asset file not found');
    }
    const stat = await fs.stat(target);
    return { sizeBytes: stat.size };
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    return this.readLocalFile(key);
  }

  async getObjectText(key: string): Promise<string> {
    const data = await this.readLocalFile(key);
    return data.toString('utf8');
  }

  async getSignedUploadUrl(params: SignedUploadUrlParams) {
    const safeKey = normalizeStorageKey(params.key);
    const expires =
      Math.floor(Date.now() / 1000) + (params.expiresInSeconds ?? 900);
    const sig = this.signKey(safeKey, expires);
    return {
      uploadUrl: `/api/v1/storage/local/upload?key=${encodeURIComponent(safeKey)}&expires=${expires}&sig=${sig}`,
      key: safeKey,
      method: 'PUT' as const,
    };
  }

  async getSignedDownloadUrl(params: SignedDownloadUrlParams): Promise<string> {
    const safeKey = normalizeStorageKey(params.key);
    const expires =
      Math.floor(Date.now() / 1000) + (params.expiresInSeconds ?? 900);
    const sig = this.signKey(safeKey, expires);
    return `/api/v1/storage/local/file?key=${encodeURIComponent(safeKey)}&expires=${expires}&sig=${sig}`;
  }

  async uploadBuffer(params: UploadBufferParams) {
    const safeKey = normalizeStorageKey(params.key);
    const destination = this.resolveLocalFilePath(safeKey);
    await fs.ensureDir(path.dirname(destination));

    if (params.optimizeImage && params.contentType.startsWith('image/')) {
      const optimized = await sharp(params.buffer)
        .webp({ quality: 85 })
        .toBuffer();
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

  async uploadFileFromPath(params: UploadFileFromPathParams) {
    const safeKey = normalizeStorageKey(params.key);
    const destination = this.resolveLocalFilePath(safeKey);
    await fs.ensureDir(path.dirname(destination));
    await fs.copy(params.filePath, destination, { overwrite: true });
    const url = await this.getSignedDownloadUrl({
      key: safeKey,
      expiresInSeconds: 3600,
    });
    return { key: safeKey, url };
  }

  async downloadToPath(key: string, destinationPath: string): Promise<void> {
    const source = this.resolveLocalFilePath(key);
    const exists = await fs.pathExists(source);
    if (!exists) {
      throw new NotFoundException('Source asset not found');
    }
    await fs.ensureDir(path.dirname(destinationPath));
    await fs.copy(source, destinationPath, { overwrite: true });
  }

  async initiateMultipartUpload(params: InitiateMultipartUploadParams) {
    const safeKey = normalizeStorageKey(params.key);
    const uploadId = randomUUID().replace(/-/g, '');
    const dir = this.resolveMultipartDir(uploadId);
    await fs.ensureDir(dir);
    await fs.writeJson(path.join(dir, 'meta.json'), {
      key: safeKey,
      contentType: params.contentType,
      createdAt: new Date().toISOString(),
    });
    return {
      uploadMode: 'local_chunked' as const,
      uploadId,
      key: safeKey,
    };
  }

  async getSignedMultipartPartUrl(params: SignedMultipartPartUrlParams) {
    const safeKey = normalizeStorageKey(params.key);
    const safeUploadId = assertValidUploadId(params.uploadId);
    const expires =
      Math.floor(Date.now() / 1000) + (params.expiresInSeconds ?? 1800);
    const sig = this.signMultipartPart(
      safeKey,
      safeUploadId,
      params.partNumber,
      expires,
    );
    return {
      uploadUrl: `/api/v1/storage/local/multipart?key=${encodeURIComponent(safeKey)}&uploadId=${encodeURIComponent(safeUploadId)}&partNumber=${params.partNumber}&expires=${expires}&sig=${sig}`,
      partNumber: params.partNumber,
      method: 'PUT' as const,
    };
  }

  async writeLocalMultipartPartStream(
    uploadId: string,
    partNumber: number,
    stream: NodeJS.ReadableStream,
  ): Promise<{ etag: string; sizeBytes: number }> {
    const dir = this.resolveMultipartDir(uploadId);
    const metaPath = path.join(dir, 'meta.json');
    if (!(await fs.pathExists(metaPath))) {
      throw new NotFoundException('Multipart upload session not found');
    }
    const partPath = path.join(dir, `part-${partNumber}`);
    const hash = createHash('md5');
    let sizeBytes = 0;

    const writeStream = fs.createWriteStream(partPath);
    stream.on('data', (chunk: Buffer) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      sizeBytes += buf.length;
      hash.update(buf);
    });

    try {
      await pipeline(stream, writeStream);
    } catch (err) {
      writeStream.destroy();
      await fs.remove(partPath).catch(() => {});
      throw err;
    }
    return {
      etag: `"${hash.digest('hex')}"`,
      sizeBytes,
    };
  }

  async completeMultipartUpload(params: CompleteMultipartUploadParams) {
    const safeKey = normalizeStorageKey(params.key);
    const dir = this.resolveMultipartDir(params.uploadId);
    const metaPath = path.join(dir, 'meta.json');
    if (!(await fs.pathExists(metaPath))) {
      throw new NotFoundException('Multipart upload session not found');
    }
    const meta = await fs.readJson(metaPath);
    if (meta.key !== safeKey) {
      throw new BadRequestException('Multipart key mismatch');
    }

    const sortedParts = [...params.parts].sort(
      (a, b) => a.partNumber - b.partNumber,
    );
    const destination = this.resolveLocalFilePath(safeKey);
    await fs.ensureDir(path.dirname(destination));
    const tempDest = `${destination}.assembling-${randomUUID().slice(0, 8)}`;

    const out = fs.createWriteStream(tempDest);
    try {
      for (const part of sortedParts) {
        const partPath = path.join(dir, `part-${part.partNumber}`);
        if (!(await fs.pathExists(partPath))) {
          throw new BadRequestException(
            `Uploaded chunk ${part.partNumber} is missing`,
          );
        }
        await new Promise<void>((resolve, reject) => {
          const inp = fs.createReadStream(partPath);
          inp.on('error', reject);
          inp.on('end', resolve);
          inp.pipe(out, { end: false });
        });
      }
      await new Promise<void>((resolve, reject) => {
        out.on('error', reject);
        out.end(() => resolve());
      });
      await fs.move(tempDest, destination, { overwrite: true });
    } catch (err) {
      out.destroy();
      await fs.remove(tempDest).catch(() => {});
      throw err;
    }

    const stat = await fs.stat(destination);
    await fs.remove(dir);
    return {
      key: safeKey,
      sizeBytes: stat.size,
    };
  }

  async abortMultipartUpload(params: AbortMultipartUploadParams): Promise<void> {
    const dir = this.resolveMultipartDir(params.uploadId);
    await fs.remove(dir);
  }

  async deleteFile(key: string): Promise<void> {
    const destination = this.resolveLocalFilePath(key);
    await fs.remove(destination);
  }

  async deletePrefix(prefix: string): Promise<void> {
    const destination = this.resolveLocalFilePath(prefix);
    await fs.remove(destination);
  }
}

@Injectable()
export class S3StorageService implements StorageAdapter {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService) {
    const endpoint = this.configService.get<string>('S3_ENDPOINT')?.trim();
    const accessKeyId = (
      this.configService.get<string>('AWS.AWS_ACCESS_KEY_ID') ||
      this.configService.get<string>('AWS_ACCESS_KEY_ID')
    )?.trim();
    const secretAccessKey = (
      this.configService.get<string>('AWS.AWS_SECRET_ACCESS_KEY') ||
      this.configService.get<string>('AWS_SECRET_ACCESS_KEY')
    )?.trim();

    this.bucket = (
      this.configService.get<string>('AWS.AWS_BUCKET_NAME') ||
      this.configService.get<string>('AWS_BUCKET_NAME') ||
      ''
    ).trim();
    this.s3 = new S3Client({
      region: (
        this.configService.get<string>('AWS.AWS_REGION') ||
        this.configService.get<string>('AWS_REGION') ||
        'auto'
      ).trim(),
      ...(accessKeyId && secretAccessKey
        ? { credentials: { accessKeyId, secretAccessKey } }
        : {}),
      ...(endpoint
        ? {
            endpoint,
            forcePathStyle: true,
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
          }
        : {}),
    });
  }

  buildTenantKey(tenantId: string, folder: string, fileName: string): string {
    const safeFolder =
      folder
        .split('/')
        .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, ''))
        .filter(Boolean)
        .join('/') || 'assets';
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

  async getObjectBuffer(key: string): Promise<Buffer> {
    const safeKey = normalizeStorageKey(key);
    const res = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    );
    if (!res.Body) {
      throw new NotFoundException('Asset object body empty');
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async getObjectText(key: string): Promise<string> {
    const safeKey = normalizeStorageKey(key);
    const res = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    );
    if (!res.Body) {
      throw new NotFoundException('Asset object body empty');
    }
    return res.Body.transformToString('utf-8');
  }

  async statObject(key: string): Promise<ObjectMetadata> {
    const safeKey = normalizeStorageKey(key);
    const head = await this.s3.send(
      new HeadObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    );
    return {
      sizeBytes: Number(head.ContentLength || 0),
      contentType: head.ContentType,
    };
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
        ...(params.cacheControl ? { CacheControl: params.cacheControl } : {}),
      }),
    );

    const url = await this.getSignedDownloadUrl({
      key: safeKey,
      expiresInSeconds: 3600,
    });
    return { key: safeKey, url };
  }

  async uploadFileFromPath(params: UploadFileFromPathParams) {
    const safeKey = normalizeStorageKey(params.key);
    const stream = fs.createReadStream(params.filePath);
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
        Body: stream,
        ContentType: params.contentType,
        ...(params.cacheControl ? { CacheControl: params.cacheControl } : {}),
      }),
    );
    const url = await this.getSignedDownloadUrl({
      key: safeKey,
      expiresInSeconds: 3600,
    });
    return { key: safeKey, url };
  }

  async downloadToPath(key: string, destinationPath: string): Promise<void> {
    const safeKey = normalizeStorageKey(key);
    const res = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    );
    if (!res.Body) {
      throw new NotFoundException('Asset object body empty');
    }
    await fs.ensureDir(path.dirname(destinationPath));
    const writeStream = fs.createWriteStream(destinationPath);
    await pipeline(res.Body as NodeJS.ReadableStream, writeStream);
  }

  async initiateMultipartUpload(params: InitiateMultipartUploadParams) {
    const safeKey = normalizeStorageKey(params.key);
    const res = await this.s3.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: safeKey,
        ContentType: params.contentType,
      }),
    );
    if (!res.UploadId) {
      throw new BadRequestException('Failed to initiate S3 multipart upload');
    }
    return {
      uploadMode: 's3_multipart' as const,
      uploadId: res.UploadId,
      key: safeKey,
    };
  }

  async getSignedMultipartPartUrl(params: SignedMultipartPartUrlParams) {
    const safeKey = normalizeStorageKey(params.key);
    const cmd = new UploadPartCommand({
      Bucket: this.bucket,
      Key: safeKey,
      UploadId: params.uploadId,
      PartNumber: params.partNumber,
    });
    const uploadUrl = await getSignedUrl(this.s3, cmd, {
      expiresIn: params.expiresInSeconds ?? 1800,
    });
    return {
      uploadUrl,
      partNumber: params.partNumber,
      method: 'PUT' as const,
    };
  }

  async completeMultipartUpload(params: CompleteMultipartUploadParams) {
    const safeKey = normalizeStorageKey(params.key);
    const sorted = [...params.parts]
      .sort((a, b) => a.partNumber - b.partNumber)
      .map((p) => ({ PartNumber: p.partNumber, ETag: p.etag }));
    await this.s3.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: safeKey,
        UploadId: params.uploadId,
        MultipartUpload: { Parts: sorted },
      }),
    );
    const meta = await this.statObject(safeKey);
    return {
      key: safeKey,
      sizeBytes: meta.sizeBytes,
    };
  }

  async abortMultipartUpload(params: AbortMultipartUploadParams): Promise<void> {
    const safeKey = normalizeStorageKey(params.key);
    await this.s3.send(
      new AbortMultipartUploadCommand({
        Bucket: this.bucket,
        Key: safeKey,
        UploadId: params.uploadId,
      }),
    );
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

  async deletePrefix(prefix: string): Promise<void> {
    const safePrefix = normalizeStorageKey(prefix);
    let continuationToken: string | undefined;
    do {
      const listed = await this.s3.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: safePrefix,
          ContinuationToken: continuationToken,
        }),
      );
      const objects = (listed.Contents || [])
        .map((obj) => (obj.Key ? { Key: obj.Key } : null))
        .filter((x): x is { Key: string } => Boolean(x));

      if (objects.length > 0) {
        await this.s3.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: objects, Quiet: true },
          }),
        );
      }
      continuationToken = listed.IsTruncated
        ? listed.NextContinuationToken
        : undefined;
    } while (continuationToken);
  }
}
