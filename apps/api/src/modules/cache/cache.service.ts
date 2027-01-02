import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

interface MemorySetEntry {
  values: Set<string>;
  expiresAt: number;
}

/**
 * Scalable cache abstraction backed by Redis when REDIS_URL is configured,
 * with automatic fallback to an in-memory TTL store for local dev and tests.
 */
@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly memory = new Map<string, MemoryEntry>();
  private readonly memorySets = new Map<string, MemorySetEntry>();
  private redis: Redis | null = null;
  private redisReady = false;
  private readonly keyPrefix = 'openlms:';

  constructor(private readonly configService?: ConfigService) {}

  async onModuleInit() {
    const redisUrl = this.configService?.get<string>('REDIS_URL');
    if (!redisUrl) {
      this.logger.log(
        'REDIS_URL not configured — using in-memory TTL cache fallback',
      );
      return;
    }

    try {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });

      this.redis.on('ready', () => {
        this.redisReady = true;
        this.logger.log('Connected to Redis cache');
      });

      this.redis.on('error', (err) => {
        if (this.redisReady) {
          this.logger.warn(`Redis error, falling back to memory: ${err.message}`);
        }
        this.redisReady = false;
      });

      this.redis.on('close', () => {
        this.redisReady = false;
      });

      await this.redis.connect();
    } catch (err) {
      this.logger.warn(
        `Unable to connect to Redis (${err instanceof Error ? err.message : 'unknown error'}); using in-memory fallback`,
      );
      this.redisReady = false;
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      await this.redis.quit().catch(() => undefined);
    }
  }

  private namespacedKey(key: string): string {
    return `${this.keyPrefix}${key}`;
  }

  isRedisReady(): boolean {
    return Boolean(this.redis && this.redisReady);
  }

  async publish(channel: string, payload: unknown): Promise<boolean> {
    if (!this.redis || !this.redisReady) {
      return false;
    }

    const fullChannel = this.namespacedKey(channel);
    try {
      const message =
        typeof payload === 'string' ? payload : JSON.stringify(payload);
      await this.redis.publish(fullChannel, message);
      return true;
    } catch (err) {
      this.logger.warn(
        `Redis PUBLISH failed on ${channel}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  async subscribe(
    channel: string,
    onMessage: (rawMessage: string) => void,
  ): Promise<(() => Promise<void>) | null> {
    if (!this.redis || !this.redisReady) {
      return null;
    }

    const fullChannel = this.namespacedKey(channel);
    const subscriber = this.redis.duplicate({
      lazyConnect: true,
      enableOfflineQueue: true,
    });
    subscriber.on('error', (err) => {
      this.logger.warn(
        `Redis subscriber error on ${channel}: ${err instanceof Error ? err.message : String(err)}`,
      );
    });

    const handleMessage = (ch: string, msg: string) => {
      if (ch === fullChannel) {
        onMessage(msg);
      }
    };
    subscriber.on('message', handleMessage);

    try {
      if (subscriber.status !== 'ready') {
        await subscriber.connect();
      }
      await subscriber.subscribe(fullChannel);
    } catch (err) {
      this.logger.warn(
        `Redis SUBSCRIBE failed on ${channel}: ${err instanceof Error ? err.message : String(err)}`,
      );
      subscriber.off('message', handleMessage);
      await subscriber.quit().catch(() => undefined);
      return null;
    }

    return async () => {
      subscriber.off('message', handleMessage);
      await subscriber.unsubscribe(fullChannel).catch(() => undefined);
      await subscriber.quit().catch(() => undefined);
    };
  }

  async get<T>(key: string): Promise<T | null> {
    const fullKey = this.namespacedKey(key);

    if (this.redis && this.redisReady) {
      try {
        const raw = await this.redis.get(fullKey);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch (err) {
        this.logger.warn(
          `Redis GET failed for ${key}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const entry = this.memory.get(fullKey);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memory.delete(fullKey);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async set<T>(key: string, value: T, ttlSeconds = 300): Promise<void> {
    const fullKey = this.namespacedKey(key);
    const serialized = JSON.stringify(value);

    if (this.redis && this.redisReady) {
      try {
        await this.redis.set(fullKey, serialized, 'EX', ttlSeconds);
        return;
      } catch (err) {
        this.logger.warn(
          `Redis SET failed for ${key}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    this.memory.set(fullKey, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    const fullKey = this.namespacedKey(key);
    this.memory.delete(fullKey);

    if (this.redis && this.redisReady) {
      try {
        await this.redis.del(fullKey);
      } catch (err) {
        this.logger.warn(
          `Redis DEL failed for ${key}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  async getOrSet<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T | null>,
  ): Promise<T | null> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const fresh = await loader();
    if (fresh !== null && fresh !== undefined) {
      await this.set(key, fresh, ttlSeconds);
    }
    return fresh;
  }

  async incrementCounter(key: string, ttlSeconds: number): Promise<number> {
    const fullKey = this.namespacedKey(key);

    if (this.redis && this.redisReady) {
      try {
        const nextVal = await this.redis.incr(fullKey);
        if (nextVal === 1) {
          await this.redis.expire(fullKey, ttlSeconds);
        }
        return nextVal;
      } catch (err) {
        this.logger.warn(
          `Redis INCR failed for ${key}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }

    }

    const existing = this.memory.get(fullKey);
    const now = Date.now();
    if (!existing || now > existing.expiresAt) {
      this.memory.set(fullKey, {
        value: '1',
        expiresAt: now + ttlSeconds * 1000,
      });
      return 1;
    }

    const next = (Number(JSON.parse(existing.value)) || 0) + 1;
    existing.value = JSON.stringify(next);
    return next;
  }

  async addToSet(
    key: string,
    member: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const fullKey = this.namespacedKey(key);
    if (this.redis && this.redisReady) {
      try {
        const inserted = await this.redis.sadd(fullKey, member);
        if (inserted === 1) {
          await this.redis.expire(fullKey, ttlSeconds);
        }
        return inserted === 1;
      } catch (err) {
        this.logger.warn(
          `Redis SADD failed for ${key}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const now = Date.now();
    let entry = this.memorySets.get(fullKey);
    if (!entry || now > entry.expiresAt) {
      entry = {
        values: new Set<string>(),
        expiresAt: now + ttlSeconds * 1000,
      };
      this.memorySets.set(fullKey, entry);
    }
    const size = entry.values.size;
    entry.values.add(member);
    return entry.values.size > size;
  }
}
