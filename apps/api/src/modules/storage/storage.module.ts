import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Module,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import fs from 'fs-extra';
import * as path from 'path';
import { AuthenticatedActor, Permission } from '@openlms/types';
import { Request, Response } from 'express';
import { z } from 'zod';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { AssetsModule } from 'src/modules/common/module/assets/assets.module';
import { AssetsService } from 'src/modules/common/module/assets/assets.service';
import { StorageAdapter } from 'src/modules/common/service/Storage/interface/StorageAdapter';
import {
  LocalStorageService,
  S3StorageService,
} from 'src/modules/common/service/Storage/Storage.service';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';

const PresignUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(120),
  folder: z.string().trim().min(1).max(40).default('media'),
});

const ALLOWED_BRAND_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);

const MAX_BRAND_IMAGE_BYTES = 5 * 1024 * 1024;

@ApiTags('Storage')
@Controller('storage')
export class StorageController {
  constructor(
    @Inject(StorageAdapter) private readonly storage: StorageAdapter,
    private readonly assetsService: AssetsService,
    private readonly requestContext: RequestContext,
    private readonly configService: ConfigService,
  ) {}

  @Post('upload-url')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  async createUploadUrl(
    @Body(new ZodValidationPipe(PresignUploadSchema))
    body: z.infer<typeof PresignUploadSchema>,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    const key = this.storage.buildTenantKey(
      tenantId,
      body.folder,
      body.fileName,
    );
    return this.storage.getSignedUploadUrl({
      key,
      contentType: body.contentType,
      expiresInSeconds: 900,
    });
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(
    @CurrentActor() actor: AuthenticatedActor,
    @UploadedFile() file: Express.Multer.File,
    @Query('folder') folder = 'media',
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const tenantId = this.requestContext.get('tenantId')!;
    const key = this.storage.buildTenantKey(
      tenantId,
      folder,
      file.originalname,
    );
    const uploaded = await this.storage.uploadBuffer({
      key,
      buffer: file.buffer,
      contentType: file.mimetype,
      optimizeImage: file.mimetype.startsWith('image/'),
    });

    const asset = await this.assetsService.createAssetsRecord({
      name: file.originalname,
      url: uploaded.url,
      storage: this.configService.get<string>('STORAGE') || 'local',
      size: file.size,
      type: file.mimetype,
      key: uploaded.key,
      userId: actor.userId,
    });

    return {
      id: String(asset._id),
      key: uploaded.key,
      url: uploaded.url,
      mimeType: file.mimetype,
      size: file.size,
    };
  }

  private async uploadPublicImage(params: {
    file: Express.Multer.File | undefined;
    scopeTenantId: string;
    folder: 'brand' | 'avatars' | 'courses';
    fileNamePrefix?: string;
    actorUserId: string;
    allowIco?: boolean;
    missingMessage: string;
    sizeMessage: string;
  }) {
    if (!params.file) {
      throw new BadRequestException(params.missingMessage);
    }
    if (params.file.size > MAX_BRAND_IMAGE_BYTES) {
      throw new BadRequestException(params.sizeMessage);
    }

    const allowed = params.allowIco
      ? ALLOWED_BRAND_IMAGE_MIMES
      : new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
    if (!allowed.has(params.file.mimetype)) {
      throw new BadRequestException(
        params.allowIco
          ? 'Unsupported brand image format. Upload PNG, JPG, WebP, or ICO.'
          : 'Unsupported image format. Upload PNG, JPG, or WebP.',
      );
    }

    const key = this.storage.buildTenantKey(
      params.scopeTenantId,
      params.folder,
      `${params.fileNamePrefix || ''}${params.file.originalname}`,
    );
    const shouldOptimize =
      params.file.mimetype === 'image/png' ||
      params.file.mimetype === 'image/jpeg' ||
      params.file.mimetype === 'image/jpg' ||
      params.file.mimetype === 'image/webp';

    const uploaded = await this.storage.uploadBuffer({
      key,
      buffer: params.file.buffer,
      contentType: params.file.mimetype,
      optimizeImage: shouldOptimize,
    });

    const publicUrl = `/api/v1/storage/public?key=${encodeURIComponent(uploaded.key)}`;
    const asset = await this.assetsService.createAssetsRecord({
      name: params.file.originalname,
      url: publicUrl,
      storage: this.configService.get<string>('STORAGE') || 'local',
      size: params.file.size,
      type: params.file.mimetype,
      key: uploaded.key,
      userId: params.actorUserId,
    });

    return {
      id: String(asset._id),
      key: uploaded.key,
      url: publicUrl,
      mimeType: params.file.mimetype,
      size: params.file.size,
    };
  }

  @Post('brand-upload')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_WRITE)
  @UseInterceptors(FileInterceptor('file'))
  async uploadBrandImage(
    @CurrentActor() actor: AuthenticatedActor,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.uploadPublicImage({
      file,
      scopeTenantId: tenantId,
      folder: 'brand',
      actorUserId: actor.userId,
      allowIco: true,
      missingMessage: 'Brand image file is required',
      sizeMessage: 'Brand image must be 5 MB or smaller',
    });
  }

  @Post('course-cover-upload')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  @UseInterceptors(FileInterceptor('file'))
  async uploadCourseCoverImage(
    @CurrentActor() actor: AuthenticatedActor,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.uploadPublicImage({
      file,
      scopeTenantId: tenantId,
      folder: 'courses',
      actorUserId: actor.userId,
      allowIco: false,
      missingMessage: 'Course cover image file is required',
      sizeMessage: 'Course cover image must be 5 MB or smaller',
    });
  }

  @Post('avatar-upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file'))
  async uploadAvatarImage(
    @CurrentActor() actor: AuthenticatedActor,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const scopeTenant = this.requestContext.get('tenantId') || 'global';
    return this.uploadPublicImage({
      file,
      scopeTenantId: scopeTenant,
      folder: 'avatars',
      fileNamePrefix: `${actor.userId}-`,
      actorUserId: actor.userId,
      allowIco: false,
      missingMessage: 'Avatar image file is required',
      sizeMessage: 'Profile picture must be 5 MB or smaller',
    });
  }

  @Get('public')
  async servePublicBrandAsset(
    @Query('key') key: string,
    @Res() res: Response,
  ) {
    const cleanKey = (key || '').trim().replace(/^\/+/, '');
    if (
      !cleanKey ||
      cleanKey.includes('..') ||
      !/^tenants\/[a-zA-Z0-9_-]+\/(brand|avatars|courses)\/[^/]+$/.test(cleanKey)
    ) {
      throw new ForbiddenException(
        'Only tenant brand, avatar, and course cover assets are public',
      );
    }

    if (!(this.storage instanceof LocalStorageService)) {
      const signed = await this.storage.getSignedDownloadUrl({
        key: cleanKey,
        expiresInSeconds: 3600,
      });
      return res.redirect(signed);
    }

    const data = await this.storage.readLocalFile(cleanKey);
    const header = data.subarray(0, 12).toString('ascii');
    if (header.startsWith('RIFF') && header.includes('WEBP')) {
      res.type('image/webp');
    } else if (data[0] === 0x89 && data[1] === 0x50) {
      res.type('image/png');
    } else if (data[0] === 0xff && data[1] === 0xd8) {
      res.type('image/jpeg');
    } else {
      const ext = path.extname(cleanKey);
      if (ext) res.type(ext);
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(data);
  }

  @Put('local/upload')
  async handleLocalSignedPut(
    @Query('key') key: string,
    @Query('expires') expiresStr: string,
    @Query('sig') sig: string,
    @Req() req: Request,
  ) {
    if (!(this.storage instanceof LocalStorageService)) {
      throw new BadRequestException('Local upload endpoint is disabled');
    }

    const expires = Number(expiresStr);
    if (!this.storage.verifySignedKey(key, expires, sig)) {
      throw new ForbiddenException('Invalid or expired signed upload URL');
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const buffer = Buffer.concat(chunks);
    return this.storage.uploadBuffer({
      key,
      buffer,
      contentType: req.headers['content-type'] || 'application/octet-stream',
    });
  }

  @Put('local/multipart')
  async handleLocalMultipartPut(
    @Query('key') key: string,
    @Query('uploadId') uploadId: string,
    @Query('partNumber') partNumberStr: string,
    @Query('expires') expiresStr: string,
    @Query('sig') sig: string,
    @Req() req: Request,
  ) {
    if (!(this.storage instanceof LocalStorageService)) {
      throw new BadRequestException('Local multipart endpoint is disabled');
    }

    const partNumber = Number(partNumberStr);
    const expires = Number(expiresStr);
    if (
      !this.storage.verifyMultipartPart(
        key,
        uploadId,
        partNumber,
        expires,
        sig,
      )
    ) {
      throw new ForbiddenException(
        'Invalid or expired signed multipart upload URL',
      );
    }

    const result = await this.storage.writeLocalMultipartPartStream(
      uploadId,
      partNumber,
      req,
    );
    return {
      partNumber,
      etag: result.etag,
      sizeBytes: result.sizeBytes,
    };
  }

  @Get('local/file')
  async serveLocalSignedFile(
    @Query('key') key: string,
    @Query('expires') expiresStr: string,
    @Query('sig') sig: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!(this.storage instanceof LocalStorageService)) {
      throw new BadRequestException('Local file endpoint is disabled');
    }

    const expires = Number(expiresStr);
    if (!this.storage.verifySignedKey(key, expires, sig)) {
      throw new ForbiddenException('Invalid or expired signed asset URL');
    }

    const filePath = this.storage.resolveLocalFilePath(key);
    const { sizeBytes } = await this.storage.statObject(key);
    const ext = path.extname(key).toLowerCase();

    const MIME_BY_EXT: Record<string, string> = {
      '.m3u8': 'application/vnd.apple.mpegurl',
      '.m4s': 'video/iso.segment',
      '.mp4': 'video/mp4',
      '.ts': 'video/mp2t',
      '.vtt': 'text/vtt; charset=utf-8',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.webp': 'image/webp',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.pdf': 'application/pdf',
    };
    if (MIME_BY_EXT[ext]) {
      res.type(MIME_BY_EXT[ext]);
    } else if (ext) {
      res.type(ext);
    }

    res.setHeader('Accept-Ranges', 'bytes');
    if (ext === '.m4s' || ext === '.ts' || ext === '.webp') {
      res.setHeader('Cache-Control', 'private, max-age=86400');
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && sizeBytes > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        res.setHeader('Content-Range', `bytes */${sizeBytes}`);
        return res.status(416).end();
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2]
        ? Math.min(Number(match[2]), sizeBytes - 1)
        : sizeBytes - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start > end ||
        start >= sizeBytes
      ) {
        res.setHeader('Content-Range', `bytes */${sizeBytes}`);
        return res.status(416).end();
      }

      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${sizeBytes}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(sizeBytes));
    fs.createReadStream(filePath).pipe(res);
  }
}

@Module({
  imports: [AssetsModule],
  controllers: [StorageController],
  providers: [
    {
      provide: StorageAdapter,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const provider = (
          configService.get<string>('STORAGE') ||
          configService.get<string>('STORAGE_PROVIDER') ||
          ''
        )
          .trim()
          .toLowerCase();
        if (provider === 's3' || provider === 'r2') {
          return new S3StorageService(configService);
        }
        return new LocalStorageService(configService);
      },
    },
  ],
  exports: [StorageAdapter],
})
export class StorageModule {}
