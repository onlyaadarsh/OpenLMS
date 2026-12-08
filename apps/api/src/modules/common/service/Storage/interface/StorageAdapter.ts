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
}

export const StorageAdapter = 'StorageAdapter';
