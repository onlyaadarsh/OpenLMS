import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HlsDeliveryService } from './hls-delivery.service';

describe('HlsDeliveryService', () => {
  const storageMock: any = {
    getSignedDownloadUrl: jest
      .fn()
      .mockImplementation(({ key }: { key: string }) =>
        Promise.resolve(`https://cdn.example.com/signed/${encodeURIComponent(key)}`),
      ),
    getObjectText: jest.fn(),
  };

  const cacheStore = new Map<string, unknown>();
  const cacheMock: any = {
    get: jest.fn(async (key: string) => cacheStore.get(key) ?? null),
    set: jest.fn(async (key: string, val: unknown) => {
      cacheStore.set(key, val);
    }),
    getOrSet: jest.fn(
      async (key: string, _ttl: number, loader: () => Promise<unknown>) => {
        if (cacheStore.has(key)) return cacheStore.get(key);
        const loaded = await loader();
        if (loaded !== null && loaded !== undefined) cacheStore.set(key, loaded);
        return loaded;
      },
    ),
  };

  const service = new HlsDeliveryService(
    new ConfigService({ HLS_STREAM_SIGNING_SECRET: 'super-secret-key' }),
    {} as any,
    cacheMock,
    storageMock,
  );

  it('mints and verifies HMAC playback tokens and rejects tampered or wrong video IDs', () => {
    const token = service.mintPlaybackToken({
      userId: 'user-1',
      tenantId: 'tenant-1',
      videoId: 'vid-100',
      lessonId: 'les-9',
      ttlSeconds: 300,
    });

    const verified = service.verifyPlaybackToken(token, 'vid-100');
    expect(verified.tid).toBe('tenant-1');
    expect(verified.sub).toBe('user-1');

    expect(() => service.verifyPlaybackToken(token, 'vid-999')).toThrow(
      ForbiddenException,
    );
    expect(() => service.verifyPlaybackToken(`${token}tamper`, 'vid-100')).toThrow(
      ForbiddenException,
    );

    const expired = service.mintPlaybackToken({
      userId: 'user-1',
      tenantId: 'tenant-1',
      videoId: 'vid-100',
      ttlSeconds: -10,
    });
    expect(() => service.verifyPlaybackToken(expired, 'vid-100')).toThrow(
      ForbiddenException,
    );
  });

  it('rewrites master playlists and signs fMP4 variant init + segment URIs without escaping root prefix', async () => {
    const rewrittenMaster = service.rewriteMasterPlaylistText({
      manifestText: [
        '#EXTM3U',
        '#EXT-X-VERSION:7',
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="audio_0",DEFAULT=YES,URI="audio/index.m3u8"',
        '#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,AUDIO="audio"',
        'v0/index.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,AUDIO="audio"',
        'v1/index.m3u8',
      ].join('\n'),
      videoId: 'vid-1',
      token: 'tok-abc',
    });

    expect(rewrittenMaster).toContain(
      'URI="/api/v1/videos/vid-1/hls/variant?path=audio%2Findex.m3u8&pt=tok-abc"',
    );
    expect(rewrittenMaster).toContain(
      '/api/v1/videos/vid-1/hls/variant?path=v0%2Findex.m3u8&pt=tok-abc',
    );
    expect(rewrittenMaster).toContain(
      '/api/v1/videos/vid-1/hls/variant?path=v1%2Findex.m3u8&pt=tok-abc',
    );

    const rewrittenAudioVariant = await service.rewriteVariantPlaylistText({
      manifestText: [
        '#EXTM3U',
        '#EXT-X-VERSION:7',
        '#EXT-X-TARGETDURATION:6',
        '#EXT-X-MAP:URI="init.mp4"',
        '#EXTINF:6.000,',
        'seg_00000.m4s',
        '#EXT-X-ENDLIST',
      ].join('\n'),
      hlsMasterKey: 'tenants/t1/videos/vid-1/hls/v1/master.m3u8',
      variantRelativePath: 'audio/index.m3u8',
    });
    expect(rewrittenAudioVariant).toContain(
      '#EXT-X-MAP:URI="https://cdn.example.com/signed/tenants%2Ft1%2Fvideos%2Fvid-1%2Fhls%2Fv1%2Faudio%2Finit.mp4"',
    );

    const rewrittenVariant = await service.rewriteVariantPlaylistText({
      manifestText: [
        '#EXTM3U',
        '#EXT-X-VERSION:7',
        '#EXT-X-TARGETDURATION:6',
        '#EXT-X-MAP:URI="init.mp4"',
        '#EXTINF:6.000,',
        'seg_00000.m4s',
        '#EXTINF:5.500,',
        'seg_00001.m4s',
        '#EXT-X-ENDLIST',
      ].join('\n'),
      hlsMasterKey: 'tenants/t1/videos/vid-1/hls/v1/master.m3u8',
      variantRelativePath: 'v0/index.m3u8',
    });

    expect(rewrittenVariant).toContain(
      '#EXT-X-MAP:URI="https://cdn.example.com/signed/tenants%2Ft1%2Fvideos%2Fvid-1%2Fhls%2Fv1%2Fv0%2Finit.mp4"',
    );
    expect(rewrittenVariant).toContain(
      'https://cdn.example.com/signed/tenants%2Ft1%2Fvideos%2Fvid-1%2Fhls%2Fv1%2Fv0%2Fseg_00000.m4s',
    );

    await expect(
      service.rewriteVariantPlaylistText({
        manifestText: '#EXTM3U\n../../../etc/passwd',
        hlsMasterKey: 'tenants/t1/videos/vid-1/hls/v1/master.m3u8',
        variantRelativePath: 'v0/index.m3u8',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('caches signed poster URLs so repeated list polls reuse stable URL strings', async () => {
    storageMock.getSignedDownloadUrl.mockClear();
    const first = await service.getCachedSignedDownloadUrl(
      'tenants/t1/videos/vid-1/hls/v1/poster.jpg',
    );
    const second = await service.getCachedSignedDownloadUrl(
      'tenants/t1/videos/vid-1/hls/v1/poster.jpg',
    );
    expect(first).toBe(second);
    expect(storageMock.getSignedDownloadUrl).toHaveBeenCalledTimes(1);
  });
});
