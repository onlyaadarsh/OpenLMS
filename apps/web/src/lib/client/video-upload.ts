import {
  ALLOWED_VIDEO_MIME_TYPES,
  formatStorageBytes,
  VideoProcessingStatus,
  type VideoAssetSummary,
  type VideoUploadInitiationResult,
} from '@openlms/types';

const ALLOWED_VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.m4v',
]);

export function deriveVideoTitleFromFilename(fileName: string): string {
  return (
    fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || fileName
  );
}

export function isSupportedVideoFile(
  file: Pick<File, 'name' | 'type'>,
): boolean {
  const mime = String(file.type || '').trim().toLowerCase();
  const extMatch = /\.[^.]+$/.exec(file.name);
  const ext = extMatch ? extMatch[0].toLowerCase() : '';
  const mimeOk = (ALLOWED_VIDEO_MIME_TYPES as readonly string[]).includes(mime);
  const extOk = ALLOWED_VIDEO_EXTENSIONS.has(ext);
  return mimeOk || ((!mime || mime === 'application/octet-stream') && extOk);
}

export function getFileFingerprint(
  file: Pick<File, 'name' | 'size' | 'lastModified'>,
): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export interface PlannedVideoBatchItem {
  file: File;
  title: string;
  fingerprint: string;
  reason?: string;
}

export function planVideoUploadBatch(
  files: File[],
  options: {
    enforced: boolean;
    usedBytes: number;
    reservedQueueBytes: number;
    maxStorageBytes: number | null;
    existingFingerprints?: Iterable<string>;
    singleTitleOverride?: string;
  },
): {
  accepted: PlannedVideoBatchItem[];
  skipped: PlannedVideoBatchItem[];
} {
  const accepted: PlannedVideoBatchItem[] = [];
  const skipped: PlannedVideoBatchItem[] = [];
  const seen = new Set<string>(options.existingFingerprints || []);
  let projectedReserved = Math.max(0, options.reservedQueueBytes);
  const usedBytes = Math.max(0, options.usedBytes);
  const singleTitle =
    files.length === 1 ? (options.singleTitleOverride || '').trim() : '';

  for (const file of files) {
    const fingerprint = getFileFingerprint(file);
    const title = singleTitle || deriveVideoTitleFromFilename(file.name);

    if (!isSupportedVideoFile(file)) {
      const extMatch = /\.([^.]+)$/.exec(file.name);
      const formatLabel = extMatch
        ? extMatch[1].toUpperCase()
        : file.type || 'unknown format';
      skipped.push({
        file,
        title,
        fingerprint,
        reason: `Unsupported format (${formatLabel}). Upload MP4, MOV, WebM, M4V, or MKV.`,
      });
      continue;
    }

    if (seen.has(fingerprint)) {
      skipped.push({
        file,
        title,
        fingerprint,
        reason: 'Already in the upload queue.',
      });
      continue;
    }

    if (
      options.enforced &&
      options.maxStorageBytes !== null &&
      usedBytes + projectedReserved + file.size > options.maxStorageBytes
    ) {
      const remaining = Math.max(
        0,
        options.maxStorageBytes - usedBytes - projectedReserved,
      );
      skipped.push({
        file,
        title,
        fingerprint,
        reason:
          remaining === 0
            ? `Storage full (file needs ${formatStorageBytes(file.size)}).`
            : `Exceeds remaining storage (${formatStorageBytes(remaining)} left; file is ${formatStorageBytes(file.size)}).`,
      });
      continue;
    }

    seen.add(fingerprint);
    projectedReserved += file.size;
    accepted.push({ file, title, fingerprint });
  }

  return { accepted, skipped };
}
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
} from './tenant-client';

export interface MultipartUploadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  uploadedParts: number;
  totalParts: number;
}

export function isWithinVideoSizeLimit(
  fileSizeBytes: number,
  maxFileSizeBytes?: number | null,
): boolean {
  return !maxFileSizeBytes || fileSizeBytes <= maxFileSizeBytes;
}

export function isWithinVideoStorageQuota(
  fileSizeBytes: number,
  usedBytes = 0,
  maxStorageBytes?: number | null,
): boolean {
  if (maxStorageBytes === null || maxStorageBytes === undefined) {
    return true;
  }
  return Math.max(0, usedBytes) + Math.max(0, fileSizeBytes) <= maxStorageBytes;
}

function uploadChunkWithXhr(params: {
  url: string;
  chunk: Blob;
  contentType: string;
  abortSignal?: AbortSignal;
  onChunkProgress: (loadedBytes: number) => void;
}): Promise<{ etag: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', params.url, true);

    if (params.contentType) {
      xhr.setRequestHeader('Content-Type', params.contentType);
    }

    const handleAbort = () => {
      xhr.abort();
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };

    if (params.abortSignal) {
      if (params.abortSignal.aborted) {
        handleAbort();
        return;
      }
      params.abortSignal.addEventListener('abort', handleAbort, { once: true });
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        params.onChunkProgress(ev.loaded);
      }
    };

    xhr.onload = () => {
      params.abortSignal?.removeEventListener('abort', handleAbort);
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Chunk upload failed with HTTP ${xhr.status}`));
        return;
      }

      let etag = xhr.getResponseHeader('ETag') || xhr.getResponseHeader('etag') || '';
      if (!etag && xhr.responseText) {
        try {
          const body = JSON.parse(xhr.responseText) as { etag?: string };
          if (body.etag) etag = body.etag;
        } catch {
          // ignore non-JSON S3 response body
        }
      }
      resolve({ etag: etag || `"part-${Date.now()}"` });
    };

    xhr.onerror = () => {
      params.abortSignal?.removeEventListener('abort', handleAbort);
      reject(new Error('Network error while uploading video chunk'));
    };

    xhr.send(params.chunk);
  });
}

async function uploadChunkWithRetry(params: {
  url: string;
  chunk: Blob;
  contentType: string;
  abortSignal?: AbortSignal;
  onChunkProgress: (loadedBytes: number) => void;
}): Promise<{ etag: string }> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt < 3) {
    try {
      return await uploadChunkWithXhr(params);
    } catch (err) {
      lastError = err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      attempt += 1;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Chunk upload failed');
}

export async function uploadVideoMultipart(params: {
  file: File;
  title?: string;
  tenantSlug?: string;
  abortSignal?: AbortSignal;
  partConcurrency?: number;
  onProgress?: (progress: MultipartUploadProgress) => void;
}): Promise<VideoAssetSummary> {
  const { file, tenantSlug, abortSignal, onProgress } = params;
  const headers = {
    'Content-Type': 'application/json',
    ...buildTenantClientHeaders(tenantSlug),
  };

  const title =
    (params.title || '').trim() || deriveVideoTitleFromFilename(file.name);

  const initRes = await fetch('/api/v1/videos/uploads/initiate', {
    method: 'POST',
    credentials: 'include',
    headers,
    signal: abortSignal,
    body: JSON.stringify({
      title,
      fileName: file.name,
      contentType: file.type || 'video/mp4',
      sizeBytes: file.size,
    }),
  });

  const initPayload = await initRes.json().catch(() => ({}));
  if (!initRes.ok) {
    throw new Error(
      extractApiErrorMessage(initPayload, 'Could not initiate video upload.'),
    );
  }

  const init = initPayload as VideoUploadInitiationResult;
  const videoId = init.video.id;
  const partSize = init.partSizeBytes;
  const totalParts = init.totalParts;

  try {
    const partNumbers = Array.from({ length: totalParts }, (_, i) => i + 1);
    const urlMap = new Map<number, string>();

    for (let i = 0; i < partNumbers.length; i += 50) {
      const batch = partNumbers.slice(i, i + 50);
      const urlsRes = await fetch(`/api/v1/videos/uploads/${videoId}/part-urls`, {
        method: 'POST',
        credentials: 'include',
        headers,
        signal: abortSignal,
        body: JSON.stringify({ partNumbers: batch }),
      });
      const urlsBody = await urlsRes.json().catch(() => ({}));
      if (!urlsRes.ok) {
        throw new Error(
          extractApiErrorMessage(urlsBody, 'Failed to obtain upload chunk URLs.'),
        );
      }
      for (const item of urlsBody.parts || []) {
        urlMap.set(Number(item.partNumber), String(item.uploadUrl));
      }
    }

    const loadedPerPart = new Array<number>(totalParts).fill(0);
    const completedParts: Array<{ partNumber: number; etag: string }> = [];
    let completedCount = 0;

    const emitProgress = () => {
      const loadedBytes = loadedPerPart.reduce((sum, n) => sum + n, 0);
      const percent =
        file.size > 0
          ? Math.min(99, Math.round((loadedBytes / file.size) * 100))
          : 0;
      onProgress?.({
        loadedBytes,
        totalBytes: file.size,
        percent,
        uploadedParts: completedCount,
        totalParts,
      });
    };

    let cursor = 0;
    const requestedConcurrency = Math.max(1, Math.floor(params.partConcurrency ?? 3));
    const concurrency = Math.min(requestedConcurrency, totalParts);
    const worker = async () => {
      while (cursor < partNumbers.length) {
        const partNumber = partNumbers[cursor++];
        const start = (partNumber - 1) * partSize;
        const end = Math.min(file.size, start + partSize);
        const chunk = file.slice(start, end);
        const uploadUrl = urlMap.get(partNumber);
        if (!uploadUrl) {
          throw new Error(`Missing upload URL for chunk ${partNumber}`);
        }

        const result = await uploadChunkWithRetry({
          url: uploadUrl,
          chunk,
          contentType: init.uploadMode === 'local_chunked' ? 'application/octet-stream' : '',
          abortSignal,
          onChunkProgress: (loaded) => {
            loadedPerPart[partNumber - 1] = loaded;
            emitProgress();
          },
        });

        loadedPerPart[partNumber - 1] = chunk.size;
        completedCount += 1;
        completedParts.push({ partNumber, etag: result.etag });
        emitProgress();
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    const completeRes = await fetch(
      `/api/v1/videos/uploads/${videoId}/complete`,
      {
        method: 'POST',
        credentials: 'include',
        headers,
        signal: abortSignal,
        body: JSON.stringify({ parts: completedParts }),
      },
    );
    const completeBody = await completeRes.json().catch(() => ({}));
    if (!completeRes.ok) {
      throw new Error(
        extractApiErrorMessage(completeBody, 'Could not finalize video upload.'),
      );
    }

    onProgress?.({
      loadedBytes: file.size,
      totalBytes: file.size,
      percent: 100,
      uploadedParts: totalParts,
      totalParts,
    });

    return completeBody as VideoAssetSummary;
  } catch (err) {
    // Cleanup aborted or failed multipart session cleanly
    await fetch(`/api/v1/videos/uploads/${videoId}/abort`, {
      method: 'POST',
      credentials: 'include',
      headers,
    }).catch(() => {});
    throw err;
  }
}

export function formatDurationClock(seconds?: number): string {
  const total = Math.max(0, Math.round(Number(seconds || 0)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatByteSize(bytes?: number): string {
  const n = Math.max(0, Number(bytes || 0));
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n < 1024 ** 4) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(n / 1024 ** 4).toFixed(2)} TB`;
}

export function isVideoProcessingActive(status?: VideoProcessingStatus): boolean {
  return (
    status === VideoProcessingStatus.QUEUED ||
    status === VideoProcessingStatus.VALIDATING ||
    status === VideoProcessingStatus.TRANSCODING ||
    status === VideoProcessingStatus.PACKAGING
  );
}

export function getVideoStatusLabel(status?: VideoProcessingStatus): string {
  switch (status) {
    case VideoProcessingStatus.PENDING_UPLOAD:
      return 'Uploading';
    case VideoProcessingStatus.QUEUED:
      return 'Queued';
    case VideoProcessingStatus.VALIDATING:
      return 'Inspecting';
    case VideoProcessingStatus.TRANSCODING:
      return 'Processing';
    case VideoProcessingStatus.PACKAGING:
      return 'Finishing';
    case VideoProcessingStatus.READY:
      return 'Ready (HLS)';
    case VideoProcessingStatus.FAILED:
      return 'Failed';
    default:
      return 'Processing';
  }
}

export function formatVideoProcessingStage(
  status?: VideoProcessingStatus,
  rawStage?: string,
): string {
  const stage = (rawStage || '').trim();
  const lower = stage.toLowerCase();

  switch (status) {
    case VideoProcessingStatus.PENDING_UPLOAD:
      return 'Uploading source video';
    case VideoProcessingStatus.QUEUED:
      if (lower.includes('redis_url')) return 'Waiting for video processor';
      if (lower.includes('re-queued')) return 'Re-queued for processing';
      if (lower.includes('retrying')) return 'Retrying shortly...';
      return 'Waiting to process';
    case VideoProcessingStatus.VALIDATING:
      return 'Checking video details';
    case VideoProcessingStatus.TRANSCODING:
      return 'Optimizing video for streaming';
    case VideoProcessingStatus.PACKAGING:
      return 'Creating thumbnail & finishing up';
    case VideoProcessingStatus.READY:
      return 'Ready to stream';
    case VideoProcessingStatus.FAILED:
      return 'Processing failed';
    default:
      return stage.replace(/\s*\(\d+%\)\s*$/, '').trim() || 'Processing...';
  }
}
