import { CacheService } from './cache.service';

describe('CacheService (in-memory fallback)', () => {
  let cache: CacheService;

  beforeEach(async () => {
    cache = new CacheService();
    await cache.onModuleInit();
  });

  it('stores, reads, and deletes cached JSON values', async () => {
    await cache.set('tenant:slug:acme', { tenantId: '123', slug: 'acme' }, 60);
    const hit = await cache.get<{ tenantId: string; slug: string }>(
      'tenant:slug:acme',
    );
    expect(hit).toEqual({ tenantId: '123', slug: 'acme' });

    await cache.del('tenant:slug:acme');
    expect(await cache.get('tenant:slug:acme')).toBeNull();
  });

  it('populates via loader on miss and caches subsequent calls', async () => {
    const loader = jest.fn().mockResolvedValue({ brand: 'OpenLMS' });

    const first = await cache.getOrSet('theme:1', 60, loader);
    const second = await cache.getOrSet('theme:1', 60, loader);

    expect(first).toEqual({ brand: 'OpenLMS' });
    expect(second).toEqual({ brand: 'OpenLMS' });
    expect(loader).toHaveBeenCalledTimes(1);
  });
});
