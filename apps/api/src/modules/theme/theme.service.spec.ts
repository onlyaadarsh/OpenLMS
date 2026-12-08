import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ThemeStatus } from '@openlms/types';
import { createDefaultThemeConfig } from '@openlms/theme';
import { CacheService } from '../cache/cache.service';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const actorUserId = new Types.ObjectId().toHexString();
  let cacheService: CacheService;

  beforeEach(async () => {
    cacheService = new CacheService();
    await cacheService.onModuleInit();
  });

  it('blocks publishing themes that fail WCAG 2.1 AA contrast and fixes when autoFixContrast is enabled', async () => {
    const failingTheme = createDefaultThemeConfig('Contrast Test');
    failingTheme.colors.light.primary = '#facc15';
    failingTheme.colors.light.primaryForeground = '#ffffff';

    const draftDoc: any = {
      ...failingTheme,
      _id: new Types.ObjectId(),
      tenant_id: new Types.ObjectId(tenantId),
      set(payload: any) {
        Object.assign(this, payload);
      },
    };

    const themeRepoMock: any = {
      findDraftDoc: jest.fn().mockResolvedValue(draftDoc),
      findPublishedDoc: jest.fn().mockResolvedValue(null),
      archivePublishedThemes: jest.fn().mockResolvedValue(undefined),
      saveTheme: jest.fn().mockImplementation((doc: any) => Promise.resolve(doc)),
    };

    const service = new ThemeService(themeRepoMock, cacheService);

    await expect(
      service.publishTheme(tenantId, actorUserId, { autoFixContrast: false }),
    ).rejects.toThrow(BadRequestException);

    const published = await service.publishTheme(tenantId, actorUserId, {
      autoFixContrast: true,
    });

    expect(published.contrast.valid).toBe(true);
    expect(published.theme.status).toBe(ThemeStatus.PUBLISHED);
    expect(published.css).toContain(':root {');
    expect(themeRepoMock.saveTheme).toHaveBeenCalledTimes(1);
  });

  it('caches published themes and invalidates cache on rollback', async () => {
    const validTheme = createDefaultThemeConfig('Cached Academy');
    const publishedDoc = {
      ...validTheme,
      _id: new Types.ObjectId(),
      tenant_id: new Types.ObjectId(tenantId),
      status: ThemeStatus.PUBLISHED,
      version: 2,
    };

    const themeRepoMock: any = {
      findPublishedLean: jest.fn().mockResolvedValue(publishedDoc),
      findByVersionLean: jest
        .fn()
        .mockResolvedValue({ ...publishedDoc, version: 1 }),
      findLatestVersionNumber: jest.fn().mockResolvedValue(2),
      archivePublishedThemes: jest.fn().mockResolvedValue(undefined),
      createTheme: jest
        .fn()
        .mockResolvedValue({ ...publishedDoc, version: 3 }),
    };

    const delSpy = jest.spyOn(cacheService, 'del');
    const service = new ThemeService(themeRepoMock, cacheService);

    const first = await service.getPublishedTheme(tenantId);
    const second = await service.getPublishedTheme(tenantId);
    expect(first.theme.version).toBe(2);
    expect(second.theme.version).toBe(2);
    expect(themeRepoMock.findPublishedLean).toHaveBeenCalledTimes(1);

    const restored = await service.rollbackTheme(tenantId, 1, actorUserId);
    expect(restored.theme.version).toBe(3);
    expect(delSpy).toHaveBeenCalledWith(`theme:published:${tenantId}`);
  });

  it('throws NotFoundException when rolling back to a missing version', async () => {
    const themeRepoMock: any = {
      findByVersionLean: jest.fn().mockResolvedValue(null),
    };

    const service = new ThemeService(themeRepoMock, cacheService);
    await expect(
      service.rollbackTheme(tenantId, 99, actorUserId),
    ).rejects.toThrow(NotFoundException);
  });
});
