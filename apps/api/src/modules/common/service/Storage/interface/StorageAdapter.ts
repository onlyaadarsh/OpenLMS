export interface StorageAdapter {
  uploadFile(
    file: Express.Multer.File,
  ): Promise<{ url: string; filename: string }>;

  getSignedUploadUrl(
    fileName: string,
    contentType: string,
  ): Promise<{
    uploadUrl: string;
    publicUrl: string;
    key: string;
  }>;
  deleteFile?(key: string): Promise<void>;
}

export const StorageAdapter = 'StorageAdapter';
