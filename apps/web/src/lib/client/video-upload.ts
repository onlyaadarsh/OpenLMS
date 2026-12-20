import {
  VideoProcessingStatus,
  type VideoAssetSummary,
  type VideoUploadInitiationResult,
} from '@openlms/types';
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
  maxFileSizeBytes?: number,
): boolean {
  return !maxFileSizeBytes || fileSizeBytes <= maxFileSizeBytes;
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
  onProgress?: (progress: MultipartUploadProgress) => void;
}): Promise<VideoAssetSummary> {
  const { file, tenantSlug, abortSignal, onProgress } = params;
  const headers = {
    'Content-Type': 'application/json',
    ...buildTenantClientHeaders(tenantSlug),
  };

  const title =
    (params.title || '').trim() ||
    file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() ||
    file.name;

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
    const concurrency = Math.min(3, totalParts);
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
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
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
      return 'Transcoding';
    case VideoProcessingStatus.PACKAGING:
      return 'Packaging HLS';
    case VideoProcessingStatus.READY:
      return 'Ready (HLS)';
    case VideoProcessingStatus.FAILED:
      return 'Failed';
    default:
      return 'Processing';
  }
}
