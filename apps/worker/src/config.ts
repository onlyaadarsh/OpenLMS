import fs from 'fs';
import path from 'path';

export interface WorkerConfig {
  redisUrl: string;
  mongodbUri: string;
  queueName: string;
  storageProvider: 'local' | 's3' | 'r2';
  localUploadPath: string;
  awsRegion: string;
  awsBucketName: string;
  s3Endpoint?: string;
  concurrency: number;
  ffmpegThreads: number;
  ffmpegBin: string;
  ffprobeBin: string;
  maxDurationSeconds: number;
  jobTimeoutMs: number;
  hlsSegmentDurationSeconds: number;
}

function hydrateEnvFromApiEnvFile(): void {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const candidates = [
    path.resolve(process.cwd(), `.env.${nodeEnv}`),
    path.resolve(process.cwd(), `../api/.env.${nodeEnv}`),
    path.resolve(process.cwd(), `apps/api/.env.${nodeEnv}`),
  ];

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    const preexistingKeys = new Set(Object.keys(process.env));
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed
        .slice(eqIdx + 1)
        .trim()
        .replace(/^['"]|['"]$/g, '');
      if (key && !preexistingKeys.has(key)) {
        process.env[key] = val;
      }
    }
    break;
  }
}

function resolveLocalUploadPath(rawPath: string): string {
  if (path.isAbsolute(rawPath)) return rawPath;
  // When running inside apps/worker locally, align default storage directory with apps/api/uploads
  const apiSibling = path.resolve(process.cwd(), '../api', rawPath);
  if (fs.existsSync(path.resolve(process.cwd(), '../api/package.json'))) {
    return apiSibling;
  }
  const monorepoApi = path.resolve(process.cwd(), 'apps/api', rawPath);
  if (fs.existsSync(path.resolve(process.cwd(), 'apps/api/package.json'))) {
    return monorepoApi;
  }
  return path.resolve(process.cwd(), rawPath);
}

export function loadWorkerConfig(): WorkerConfig {
  hydrateEnvFromApiEnvFile();

  const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
  const dbName = process.env.DB_NAME || 'openlms';
  const mongodbUri =
    process.env.MONGODB_URI ||
    `mongodb://127.0.0.1:27017/${dbName}?directConnection=true`;
  const rawStorage = (
    process.env.STORAGE_PROVIDER || 'local'
  )
    .trim()
    .toLowerCase();
  const storageProvider =
    rawStorage === 's3' || rawStorage === 'r2' ? rawStorage : 'local';

  return {
    redisUrl,
    mongodbUri,
    queueName: process.env.VIDEO_QUEUE_NAME || 'video-transcoding',
    storageProvider,
    localUploadPath: resolveLocalUploadPath(
      process.env.LOCAL_UPLOAD_PATH || 'uploads',
    ),
    awsRegion: (process.env.AWS_REGION || 'auto').trim(),
    awsBucketName: (process.env.AWS_BUCKET_NAME || '').trim(),
    s3Endpoint: process.env.S3_ENDPOINT?.trim() || undefined,
    concurrency: Math.max(1, Number(process.env.WORKER_CONCURRENCY || 1)),
    ffmpegThreads: Math.max(0, Number(process.env.FFMPEG_THREADS || 2)),
    ffmpegBin: process.env.FFMPEG_BIN || 'ffmpeg',
    ffprobeBin: process.env.FFPROBE_BIN || 'ffprobe',
    maxDurationSeconds: Math.max(
      60,
      Number(process.env.VIDEO_MAX_DURATION_SECONDS || 14400),
    ),
    jobTimeoutMs: Math.max(
      60_000,
      Number(process.env.HLS_JOB_TIMEOUT_MS || 30 * 60 * 1000),
    ),
    hlsSegmentDurationSeconds: Math.max(
      2,
      Number(process.env.HLS_SEGMENT_DURATION_SECONDS || 6),
    ),
  };
}
