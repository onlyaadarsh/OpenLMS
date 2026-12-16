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

  it('connects duplicated Redis subscriber before subscribing and forwards matching messages', async () => {
    const handlers = new Map<string, (...args: any[]) => void>();
    const subscriberMock: any = {
      status: 'wait',
      on: jest.fn((ev: string, fn: (...args: any[]) => void) => {
        handlers.set(ev, fn);
      }),
      off: jest.fn(),
      connect: jest.fn(async () => {
        subscriberMock.status = 'ready';
      }),
      subscribe: jest.fn().mockResolvedValue(1),
      unsubscribe: jest.fn().mockResolvedValue(1),
      quit: jest.fn().mockResolvedValue('OK'),
    };
    const redisMock: any = {
      duplicate: jest.fn().mockReturnValue(subscriberMock),
    };

    (cache as any).redis = redisMock;
    (cache as any).redisReady = true;

    const received: string[] = [];
    const unsubscribe = await cache.subscribe('video:progress:events:t1', (msg) =>
      received.push(msg),
    );

    expect(redisMock.duplicate).toHaveBeenCalledWith({
      lazyConnect: true,
      enableOfflineQueue: true,
    });
    expect(subscriberMock.connect).toHaveBeenCalledTimes(1);
    expect(subscriberMock.subscribe).toHaveBeenCalledWith(
      'openlms:video:progress:events:t1',
    );
    expect(unsubscribe).not.toBeNull();

    handlers.get('message')?.('openlms:video:progress:events:t1', '{"pct":42}');
    handlers.get('message')?.('openlms:other', '{"pct":99}');
    expect(received).toEqual(['{"pct":42}']);

    await unsubscribe?.();
    expect(subscriberMock.unsubscribe).toHaveBeenCalledWith(
      'openlms:video:progress:events:t1',
    );
    expect(subscriberMock.quit).toHaveBeenCalledTimes(1);
  });
});
