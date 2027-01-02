import mongoose from 'mongoose';
import { Worker } from 'bullmq';
import { loadWorkerConfig } from './config';
import { createVideoTranscodeProcessor } from './processor/video-transcode.processor';
import { WorkerStorage } from './storage/worker-storage';
import { RedisVideoProgressStore } from './storage/redis-progress.store';

function parseRedisConnection(redisUrl: string) {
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

async function bootstrap() {
  const config = loadWorkerConfig();

  console.log(
    `[worker] Connecting to MongoDB and Redis queue "${config.queueName}" (concurrency=${config.concurrency}, uploadConcurrency=${config.uploadConcurrency}, threads=${config.ffmpegThreads}, preset=${config.ffmpegPreset}, scale=${config.ffmpegScaleFlags}, ladder=${config.abrLadderMode}, passthrough=${config.videoPassthroughEnabled}, storage=${config.storageProvider})`,
  );

  await mongoose.connect(config.mongodbUri);
  const redisConnection = parseRedisConnection(config.redisUrl);
  const storage = new WorkerStorage(config);
  const progressStore = new RedisVideoProgressStore(redisConnection);
  const { processor, tracker } = createVideoTranscodeProcessor(
    config,
    storage,
    progressStore,
  );

  const unsubscribeCancellations = await progressStore
    .subscribeCancellations((event) => {
      const killed = tracker.cancelJob(
        event.tenantId,
        event.videoId,
        event.version,
        event.reason,
      );
      if (killed) {
        console.log(
          `[worker] Received cancel signal for video=${event.videoId} v${event.version ?? '?'} (reason=${event.reason})`,
        );
      }
    })
    .catch((err) => {
      console.warn(
        `[worker] Cancellation Pub/Sub unavailable (falling back to Redis key/DB checks): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return null;
    });

  const worker = new Worker(config.queueName, processor, {
    connection: redisConnection,
    concurrency: config.concurrency,
    lockDuration: 300_000,
    stalledInterval: 60_000,
  });

  worker.on('completed', (job, result) => {
    console.log(`[worker] Completed job ${job.id}`, result);
  });

  worker.on('failed', (job, err) => {
    console.error(`[worker] Failed job ${job?.id}: ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error(`[worker] BullMQ error: ${err.message}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[worker] Received ${signal}, shutting down cleanly...`);
    tracker.cancelAll();
    if (unsubscribeCancellations) {
      await unsubscribeCancellations().catch(() => {});
    }
    await worker.close().catch(() => {});
    await progressStore.close?.().catch(() => {});
    await mongoose.disconnect().catch(() => {});
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[worker] Fatal startup error:', err);
  process.exit(1);
});
