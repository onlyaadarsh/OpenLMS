import {
  buildVideoProgressCacheKey,
  buildVideoProgressChannel,
  type VideoTranscodeLiveProgress,
} from '@openlms/types';
import { type ConnectionOptions, RedisConnection } from 'bullmq';

export const VIDEO_PROGRESS_KEY_PREFIX = 'openlms:';
export const VIDEO_PROGRESS_TTL_SECONDS = 3600;

export interface VideoProgressStore {
  setProgress(progress: VideoTranscodeLiveProgress): Promise<void>;
  publishTerminalEvent?(progress: VideoTranscodeLiveProgress): Promise<void>;
  clearProgress(tenantId: string, videoId: string): Promise<void>;
  close?(): Promise<void>;
}

/**
 * Persists transient video transcoding progress in Redis and notifies listeners
 * over Redis Pub/Sub so intermediate FFmpeg updates do not hammer MongoDB.
 */
export class RedisVideoProgressStore implements VideoProgressStore {
  private readonly connection: RedisConnection;

  constructor(connectionOptions: ConnectionOptions) {
    this.connection = new RedisConnection(connectionOptions, {
      blocking: false,
      skipVersionCheck: true,
    });
  }

  private fullKey(tenantId: string, videoId: string): string {
    return `${VIDEO_PROGRESS_KEY_PREFIX}${buildVideoProgressCacheKey(tenantId, videoId)}`;
  }

  private fullChannel(tenantId: string): string {
    return `${VIDEO_PROGRESS_KEY_PREFIX}${buildVideoProgressChannel(tenantId)}`;
  }

  private async publishEvent(
    client: unknown,
    progress: VideoTranscodeLiveProgress,
  ): Promise<void> {
    const pub = (
      client as { publish?: (channel: string, message: string) => Promise<number> }
    )?.publish;
    if (typeof pub === 'function') {
      await pub(this.fullChannel(progress.tenantId), JSON.stringify(progress));
    }
  }

  async setProgress(progress: VideoTranscodeLiveProgress): Promise<void> {
    try {
      const client = await this.connection.client;
      const serialized = JSON.stringify(progress);
      await client.set(
        this.fullKey(progress.tenantId, progress.videoId),
        serialized,
        { EX: VIDEO_PROGRESS_TTL_SECONDS },
      );
      await this.publishEvent(client, progress);
    } catch (err) {
      console.warn(
        `[worker] Redis live progress write failed for video ${progress.videoId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async publishTerminalEvent(
    progress: VideoTranscodeLiveProgress,
  ): Promise<void> {
    try {
      const client = await this.connection.client;
      await this.publishEvent(client, progress);
    } catch (err) {
      console.warn(
        `[worker] Redis terminal event publish failed for video ${progress.videoId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async clearProgress(tenantId: string, videoId: string): Promise<void> {
    try {
      const client = await this.connection.client;
      await client.del(this.fullKey(tenantId, videoId));
    } catch (err) {
      console.warn(
        `[worker] Redis live progress cleanup failed for video ${videoId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async close(): Promise<void> {
    await this.connection.close().catch(() => undefined);
  }
}
