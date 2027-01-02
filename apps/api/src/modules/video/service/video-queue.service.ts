import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import type { VideoTranscodeJobPayload } from '@openlms/types';

export function buildRedisConnectionOptions(redisUrl: string) {
  const parsed = new URL(redisUrl);
  const dbPath = parsed.pathname.replace(/^\/+/, '');
  const db = dbPath ? Number(dbPath) : undefined;
  return {
    host: parsed.hostname || '127.0.0.1',
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: Number.isFinite(db) ? db : undefined,
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null as null,
    enableReadyCheck: false,
  };
}

@Injectable()
export class VideoQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VideoQueueService.name);
  private queue: Queue<VideoTranscodeJobPayload> | null = null;
  private readonly queueName: string;

  constructor(private readonly configService?: ConfigService) {
    this.queueName =
      this.configService?.get<string>('VIDEO_QUEUE_NAME') || 'video-transcoding';
  }

  onModuleInit() {
    const redisUrl = this.configService?.get<string>('REDIS_URL');
    if (!redisUrl) {
      this.logger.warn(
        'REDIS_URL not configured — BullMQ video transcoding queue is inactive',
      );
      return;
    }

    try {
      this.queue = new Queue<VideoTranscodeJobPayload>(this.queueName, {
        connection: buildRedisConnectionOptions(redisUrl),
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 30_000,
          },
          removeOnComplete: 500,
          removeOnFail: 1000,
        },
      });
      this.logger.log(`BullMQ queue "${this.queueName}" initialized`);
    } catch (err) {
      this.logger.warn(
        `Failed to initialize BullMQ queue: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      this.queue = null;
    }
  }

  async onModuleDestroy() {
    if (this.queue) {
      await this.queue.close().catch(() => {});
      this.queue = null;
    }
  }

  async enqueueTranscode(
    payload: VideoTranscodeJobPayload,
  ): Promise<{ queued: boolean; jobId: string }> {
    const jobId = `video-${payload.videoId}-v${payload.version}`;
    if (!this.queue) {
      this.logger.warn(
        `Skipping BullMQ enqueue for ${jobId} because Redis queue is not active`,
      );
      return { queued: false, jobId };
    }

    await this.queue.add('transcode-hls', payload, { jobId });
    return { queued: true, jobId };
  }

  async cancelTranscodeJob(
    videoId: string,
    version?: number,
  ): Promise<{ removed: boolean }> {
    if (!this.queue || !version) {
      return { removed: false };
    }

    const jobId = `video-${videoId}-v${version}`;
    try {
      const job = await this.queue.getJob(jobId);
      if (!job) {
        return { removed: false };
      }
      const state = await job.getState();
      if (state === 'waiting' || state === 'delayed' || state === 'prioritized') {
        await job.remove();
        this.logger.log(`Removed queued BullMQ job ${jobId} (state=${state})`);
        return { removed: true };
      }
      return { removed: false };
    } catch (err) {
      // Active/locked jobs cannot be removed from BullMQ directly; stopped via Redis Pub/Sub
      this.logger.warn(
        `Could not remove BullMQ job ${jobId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { removed: false };
    }
  }
}
