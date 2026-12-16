import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { LocalStorageService, S3StorageService } from './Storage.service';

describe('LocalStorageService', () => {
  const tmpUploads = path.join(
    os.tmpdir(),
    `openlms-storage-spec-${Date.now()}`,
  );
  const storage = new LocalStorageService(
    new ConfigService({
      JWT_SECRET_KEY: 'test-secret',
      LOCAL_UPLOAD_PATH: tmpUploads,
    }),
  );

  afterAll(async () => {
    await fs.remove(tmpUploads);
  });

  it('builds tenant-prefixed keys and rejects path traversal', () => {
    const key = storage.buildTenantKey(
      'tenant-123',
      'videos/raw',
      'Intro Lesson.mp4',
    );
    expect(key).toMatch(
      /^tenants\/tenant-123\/videos\/raw\/Intro-Lesson-.*\.mp4$/,
    );

    expect(() => storage.resolveLocalFilePath('../../etc/passwd')).toThrow(
      BadRequestException,
    );
  });

  it('signs and verifies temporary upload/download keys', async () => {
    const key = 'tenants/t1/docs/workbook.pdf';
    const downloadUrl = await storage.getSignedDownloadUrl({
      key,
      expiresInSeconds: 300,
    });

    const parsed = new URL(`http://localhost${downloadUrl}`);
    const expires = Number(parsed.searchParams.get('expires'));
    const sig = parsed.searchParams.get('sig')!;

    expect(storage.verifySignedKey(key, expires, sig)).toBe(true);
    expect(storage.verifySignedKey(key, expires - 10000, sig)).toBe(false);
    expect(storage.verifySignedKey('tenants/t2/other.pdf', expires, sig)).toBe(
      false,
    );
  });

  it('handles chunked local multipart upload assembly and prefix cleanup', async () => {
    const key = 'tenants/t1/videos/demo/source.mp4';
    const init = await storage.initiateMultipartUpload({
      key,
      contentType: 'video/mp4',
    });
    expect(init.uploadMode).toBe('local_chunked');

    const part1Url = await storage.getSignedMultipartPartUrl({
      key,
      uploadId: init.uploadId,
      partNumber: 1,
      expiresInSeconds: 300,
    });
    const parsedPart1 = new URL(`http://localhost${part1Url.uploadUrl}`);
    expect(
      storage.verifyMultipartPart(
        key,
        init.uploadId,
        1,
        Number(parsedPart1.searchParams.get('expires')),
        parsedPart1.searchParams.get('sig')!,
      ),
    ).toBe(true);

    const p1 = await storage.writeLocalMultipartPartStream(
      init.uploadId,
      1,
      Readable.from([Buffer.from('hello-chunk-1-')]),
    );
    const p2 = await storage.writeLocalMultipartPartStream(
      init.uploadId,
      2,
      Readable.from([Buffer.from('world-chunk-2')]),
    );

    const completed = await storage.completeMultipartUpload({
      key,
      uploadId: init.uploadId,
      parts: [
        { partNumber: 2, etag: p2.etag },
        { partNumber: 1, etag: p1.etag },
      ],
    });
    expect(completed.sizeBytes).toBe(27);
    expect(await storage.getObjectText(key)).toBe(
      'hello-chunk-1-world-chunk-2',
    );

    await storage.deletePrefix('tenants/t1/videos/demo');
    await expect(storage.statObject(key)).rejects.toThrow();
  });

  it('configures S3StorageService for Oracle OCI S3-compatible path-style presigned URLs', async () => {
    const s3Storage = new S3StorageService(
      new ConfigService({
        STORAGE_PROVIDER: 's3',
        S3_ENDPOINT: 'https://myns.compat.objectstorage.ap-mumbai-1.oraclecloud.com',
        AWS_REGION: 'ap-mumbai-1',
        AWS_BUCKET_NAME: 'openlms-media',
        AWS_ACCESS_KEY_ID: 'oci-access-key',
        AWS_SECRET_ACCESS_KEY: 'oci-secret-key',
      }),
    );

    const signed = await s3Storage.getSignedUploadUrl({
      key: 'tenants/t1/videos/intro.mp4',
      contentType: 'video/mp4',
      expiresInSeconds: 300,
    });

    expect(signed.uploadUrl).toMatch(
      /^https:\/\/myns\.compat\.objectstorage\.ap-mumbai-1\.oraclecloud\.com\/openlms-media\/tenants\/t1\/videos\/intro\.mp4\?/,
    );
    expect(signed.uploadUrl).not.toContain('x-amz-checksum-crc32');
  });
});
