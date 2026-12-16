export interface SignedUploadUrlParams {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}

export interface SignedDownloadUrlParams {
  key: string;
  expiresInSeconds?: number;
}

export interface UploadBufferParams {
  key: string;
  buffer: Buffer;
  contentType: string;
  optimizeImage?: boolean;
  cacheControl?: string;
}

export interface UploadFileFromPathParams {
  key: string;
  filePath: string;
  contentType: string;
  cacheControl?: string;
}

export interface InitiateMultipartUploadParams {
  key: string;
  contentType: string;
}

export interface SignedMultipartPartUrlParams {
  key: string;
  uploadId: string;
  partNumber: number;
  expiresInSeconds?: number;
}

export interface CompleteMultipartUploadParams {
  key: string;
  uploadId: string;
  parts: Array<{ partNumber: number; etag: string }>;
}

export interface AbortMultipartUploadParams {
  key: string;
  uploadId: string;
}

export interface ObjectMetadata {
  sizeBytes: number;
  contentType?: string;
}

export interface StorageAdapter {
  buildTenantKey(tenantId: string, folder: string, fileName: string): string;

  getSignedUploadUrl(params: SignedUploadUrlParams): Promise<{
    uploadUrl: string;
    key: string;
    method: 'PUT';
  }>;

  getSignedDownloadUrl(params: SignedDownloadUrlParams): Promise<string>;

  uploadBuffer(params: UploadBufferParams): Promise<{
    key: string;
    url: string;
  }>;

  deleteFile(key: string): Promise<void>;

  getObjectText?(key: string): Promise<string>;

  getObjectBuffer?(key: string): Promise<Buffer>;

  statObject?(key: string): Promise<ObjectMetadata>;

  deletePrefix?(prefix: string): Promise<void>;

  uploadFileFromPath?(
    params: UploadFileFromPathParams,
  ): Promise<{ key: string; url: string }>;

  downloadToPath?(key: string, destinationPath: string): Promise<void>;

  initiateMultipartUpload?(
    params: InitiateMultipartUploadParams,
  ): Promise<{
    uploadMode: 's3_multipart' | 'local_chunked';
    uploadId: string;
    key: string;
  }>;

  getSignedMultipartPartUrl?(
    params: SignedMultipartPartUrlParams,
  ): Promise<{
    uploadUrl: string;
    partNumber: number;
    method: 'PUT';
  }>;

  completeMultipartUpload?(
    params: CompleteMultipartUploadParams,
  ): Promise<{
    key: string;
    sizeBytes: number;
  }>;

  abortMultipartUpload?(params: AbortMultipartUploadParams): Promise<void>;
}

export const StorageAdapter = 'StorageAdapter';
