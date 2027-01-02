import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import fs from 'fs-extra';
import path from 'path';
import { pipeline } from 'stream/promises';
import type { WorkerConfig } from '../config';

const MIME_BY_EXT: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.m4s': 'video/iso.segment',
  '.mp4': 'video/mp4',
  '.ts': 'video/mp2t',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.vtt': 'text/vtt; charset=utf-8',
};

function normalizeKey(key: string): string {
  const clean = path.posix.normalize(key).replace(/^\/+/, '');
  if (!clean || clean.startsWith('..') || clean.includes('/../')) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return clean;
}

async function listFilesRecursive(dir: string): Promise<string[]> {
  const results: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listFilesRecursive(full)));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

export class WorkerStorage {
  private readonly s3?: S3Client;
  private readonly localRoot: string;

  constructor(private readonly config: WorkerConfig) {
    this.localRoot = path.resolve(process.cwd(), config.localUploadPath);
    if (config.storageProvider !== 'local') {
      const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
      const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
      this.s3 = new S3Client({
        region: config.awsRegion || 'auto',
        ...(accessKeyId && secretAccessKey
          ? { credentials: { accessKeyId, secretAccessKey } }
          : {}),
        ...(config.s3Endpoint
          ? {
              endpoint: config.s3Endpoint,
              forcePathStyle: true,
              requestChecksumCalculation: 'WHEN_REQUIRED',
              responseChecksumValidation: 'WHEN_REQUIRED',
            }
          : {}),
      });
    }
  }

  private resolveLocalPath(key: string): string {
    const safeKey = normalizeKey(key);
    const resolved = path.resolve(this.localRoot, safeKey);
    if (
      !resolved.startsWith(this.localRoot + path.sep) &&
      resolved !== this.localRoot
    ) {
      throw new Error(`Local path traversal rejected: ${key}`);
    }
    return resolved;
  }

  async downloadToFile(key: string, destinationPath: string): Promise<void> {
    const safeKey = normalizeKey(key);
    await fs.ensureDir(path.dirname(destinationPath));

    if (!this.s3) {
      const source = this.resolveLocalPath(safeKey);
      if (!(await fs.pathExists(source))) {
        throw new Error(`Local source object missing: ${safeKey}`);
      }
      await fs.copy(source, destinationPath, { overwrite: true });
      return;
    }

    const res = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.config.awsBucketName,
        Key: safeKey,
      }),
    );
    if (!res.Body) {
      throw new Error(`Empty S3 body for key: ${safeKey}`);
    }
    await pipeline(
      res.Body as NodeJS.ReadableStream,
      fs.createWriteStream(destinationPath),
    );
  }

  async uploadFile(
    localFilePath: string,
    remoteKey: string,
    cacheControl: string,
  ): Promise<void> {
    const safeKey = normalizeKey(remoteKey);
    const ext = path.extname(localFilePath).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';

    if (!this.s3) {
      const target = this.resolveLocalPath(safeKey);
      await fs.ensureDir(path.dirname(target));
      await fs.copy(localFilePath, target, { overwrite: true });
      return;
    }

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.config.awsBucketName,
        Key: safeKey,
        Body: fs.createReadStream(localFilePath),
        ContentType: contentType,
        CacheControl: cacheControl,
      }),
    );
  }

  /**
   * Uploads segments & visual artifacts first, variant playlists second,
   * and master.m3u8 strictly last so no incomplete manifest is ever exposed.
   */
  async uploadHlsDirectoryAtomically(params: {
    localDir: string;
    remotePrefix: string;
    concurrency?: number;
  }): Promise<{
    masterKey: string;
    dirByteSizes: Map<string, number>;
    totalOutputBytes: number;
  }> {
    const allFiles = await listFilesRecursive(params.localDir);
    const segmentsAndVisuals: string[] = [];
    const variantPlaylists: string[] = [];
    let masterFile: string | null = null;
    const dirByteSizes = new Map<string, number>();
    let totalOutputBytes = 0;

    const fileStats = await Promise.all(
      allFiles.map(async (fullPath) => ({
        fullPath,
        rel: path.relative(params.localDir, fullPath).split(path.sep).join('/'),
        stat: await fs.stat(fullPath),
      })),
    );

    for (const { fullPath, rel, stat } of fileStats) {
      totalOutputBytes += stat.size;
      if (rel === 'master.m3u8') {
        masterFile = fullPath;
        continue;
      }

      if (rel.endsWith('.m3u8')) {
        variantPlaylists.push(fullPath);
      } else {
        segmentsAndVisuals.push(fullPath);
      }

      const topFolder = rel.includes('/') ? rel.split('/')[0] : '';
      if (topFolder) {
        dirByteSizes.set(
          topFolder,
          (dirByteSizes.get(topFolder) || 0) + stat.size,
        );
      }
    }

    if (!masterFile) {
      throw new Error('FFmpeg did not emit master.m3u8');
    }

    const defaultBatchSize = Math.max(
      1,
      Math.min(32, params.concurrency ?? this.config.uploadConcurrency ?? 12),
    );

    const uploadBatch = async (
      files: string[],
      cacheControl: string,
      batchSize = defaultBatchSize,
    ) => {
      for (let i = 0; i < files.length; i += batchSize) {
        const chunk = files.slice(i, i + batchSize);
        await Promise.all(
          chunk.map((file) => {
            const rel = path
              .relative(params.localDir, file)
              .split(path.sep)
              .join('/');
            return this.uploadFile(
              file,
              `${params.remotePrefix}/${rel}`,
              cacheControl,
            );
          }),
        );
      }
    };

    await uploadBatch(
      segmentsAndVisuals,
      'private, max-age=31536000, immutable',
    );
    await uploadBatch(variantPlaylists, 'no-store');

    const masterKey = normalizeKey(`${params.remotePrefix}/master.m3u8`);
    await this.uploadFile(masterFile, masterKey, 'no-store');

    return { masterKey, dirByteSizes, totalOutputBytes };
  }
}
