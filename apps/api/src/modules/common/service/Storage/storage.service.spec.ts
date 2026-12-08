import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalStorageService } from './Storage.service';

describe('LocalStorageService', () => {
  const storage = new LocalStorageService(
    new ConfigService({ JWT_SECRET_KEY: 'test-secret', LOCAL_UPLOAD_PATH: 'uploads' }),
  );

  it('builds tenant-prefixed keys and rejects path traversal', () => {
    const key = storage.buildTenantKey('tenant-123', 'videos', 'Intro Lesson.mp4');
    expect(key).toMatch(/^tenants\/tenant-123\/videos\/Intro-Lesson-.*\.mp4$/);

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
});
