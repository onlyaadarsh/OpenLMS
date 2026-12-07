import { Injectable } from '@nestjs/common';
import { StorageAdapter } from './interface/StorageAdapter';
import fs from 'fs-extra';
import path from 'path';
import uniqid from 'uniqid';
import sharp from 'sharp';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
// import { Storage } from '@google-cloud/storage';

@Injectable()
export class LocalStorageService implements StorageAdapter {
  constructor(private readonly configService?: ConfigService) {}
  async getSignedUploadUrl(fileName: string, contentType: string) {
    const key = `uploads/${Date.now()}-${fileName}`;
    const uploadUrl = `/upload-file/${key}`; // not truly signed, dev-only
    const publicUrl = `/uploads/${fileName}`;
    return { uploadUrl, publicUrl, key };
  }
  async uploadFile(
    file: Express.Multer.File,
  ): Promise<{ url: string; filename: string }> {
    const uploadPath = path.resolve(
      process.cwd(),
      this.configService.get('LOCAL_UPLOAD_PATH') || 'uploads',
    );
    await fs.ensureDir(uploadPath);

    const filename = this.generateFilename(file.originalname);
    const destination = path.join(uploadPath, filename);

    if (this.isImage(file)) {
      await this.optimizeImage(file.buffer, destination);
    } else {
      await fs.writeFile(destination, file.buffer as any);
    }

    return {
      url: `/uploads/${filename}`,
      filename: filename,
    };
  }

  private generateFilename(originalname: string): string {
    const name = path.parse(originalname).name;
    const extension = path.extname(originalname);
    return `${name}-${uniqid()}${extension}`;
  }
  private isImage(file: Express.Multer.File): boolean {
    return file.mimetype.startsWith('image');
  }

  private async optimizeImage(
    buffer: Buffer,
    destination: string,
  ): Promise<void> {
    await sharp(buffer).webp().toFile(destination);
  }
}

// Store Data to S3
@Injectable()
export class S3StorageService implements StorageAdapter {
  constructor(private readonly configService?: ConfigService) {}
  private s3 = new S3Client({
    region: this.configService.get('AWS.AWS_REGION'),
  });

  async uploadFile(
    file: Express.Multer.File,
  ): Promise<{ url: string; filename: string }> {
    const params = {
      Bucket: process.env.AWS_BUCKET_NAME,
      Key: file.originalname,
      Body: file.buffer,
    };
    // const uploadResult = await this.s3.upload(params).promise();
    // return uploadResult.Location;
    return { url: 's3_file_url_placeholder', filename: file.originalname };
  }
  async getSignedUploadUrl(fileName: string, contentType: string) {
    const bucket = this.configService.get('AWS_BUCKET_NAME');
    const key = `uploads/${Date.now()}-${fileName}`;

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 3600 });
    const publicUrl = `https://${bucket}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;

    return { uploadUrl, publicUrl, key };
  }
}

// store data to GCP

@Injectable()
export class GCPStorageService implements StorageAdapter {
  getSignedUploadUrl(
    fileName: string,
    contentType: string,
  ): Promise<{ uploadUrl: string; publicUrl: string; key: string }> {
    throw new Error('Method not implemented.');
  }
  private storage = new Storage();
  private bucket = this.storage.bucket(process.env.GCP_BUCKET_NAME);

  async uploadFile(
    file: Express.Multer.File,
  ): Promise<{ url: string; filename: string }> {
    const blob = this.bucket.file(file.originalname);
    const blobStream = blob.createWriteStream();
    blobStream.end(file.buffer);
    return {
      url: `https://storage.googleapis.com/${process.env.GCP_BUCKET_NAME}/${file.originalname}`,
      filename: file.originalname,
    };
  }
}
