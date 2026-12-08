import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Controller,
  Get,
  Module,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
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

  @Get('local/file')
  async serveLocalSignedFile(
    @Query('key') key: string,
    @Query('expires') expiresStr: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    if (!(this.storage instanceof LocalStorageService)) {
      throw new BadRequestException('Local file endpoint is disabled');
    }

    const expires = Number(expiresStr);
    if (!this.storage.verifySignedKey(key, expires, sig)) {
      throw new ForbiddenException('Invalid or expired signed asset URL');
    }

    const data = await this.storage.readLocalFile(key);
    return res.send(data);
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
        const provider =
          configService.get<string>('STORAGE') ||
          configService.get<string>('STORAGE_PROVIDER');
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
