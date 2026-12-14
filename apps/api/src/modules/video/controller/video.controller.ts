import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedActor,
  CompleteVideoUploadInput,
  CompleteVideoUploadSchema,
  InitiateVideoUploadInput,
  InitiateVideoUploadSchema,
  Permission,
  RequestVideoPartUrlsInput,
  RequestVideoPartUrlsSchema,
  UpdateVideoAssetInput,
  UpdateVideoAssetSchema,
} from '@openlms/types';
import { Response } from 'express';
import {
  JwtAuthGuard,
  OptionalJwtAuthGuard,
} from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { EnrollmentService } from 'src/modules/enrollment/enrollment.service';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { HlsDeliveryService } from '../service/hls-delivery.service';
import { VideoService } from '../service/video.service';

@ApiTags('Videos')
@Controller('videos')
export class VideoController {
  constructor(
    private readonly videoService: VideoService,
    private readonly hlsDelivery: HlsDeliveryService,
    private readonly enrollmentService: EnrollmentService,
    private readonly requestContext: RequestContext,
  ) {}

  @Post('uploads/initiate')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  initiateUpload(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(InitiateVideoUploadSchema))
    body: InitiateVideoUploadInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.initiateUpload(tenantId, actor.userId, body);
  }

  @Post('uploads/:videoId/part-urls')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  requestPartUrls(
    @Param('videoId') videoId: string,
    @Body(new ZodValidationPipe(RequestVideoPartUrlsSchema))
    body: RequestVideoPartUrlsInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.getUploadPartUrls(tenantId, videoId, body);
  }

  @Post('uploads/:videoId/complete')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  completeUpload(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('videoId') videoId: string,
    @Body(new ZodValidationPipe(CompleteVideoUploadSchema))
    body: CompleteVideoUploadInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.completeUpload(
      tenantId,
      videoId,
      actor.userId,
      body,
    );
  }

  @Post('uploads/:videoId/abort')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  abortUpload(@Param('videoId') videoId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.abortUpload(tenantId, videoId);
  }

  @Get()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  listVideos(
    @CurrentActor() actor: AuthenticatedActor,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.listVideos(tenantId, actor.userId, {
      status,
      search,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':videoId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  getVideoById(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('videoId') videoId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.getVideoById(tenantId, videoId, actor.userId);
  }

  @Patch(':videoId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_UPDATE)
  updateVideo(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('videoId') videoId: string,
    @Body(new ZodValidationPipe(UpdateVideoAssetSchema))
    body: UpdateVideoAssetInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.updateVideo(tenantId, videoId, actor.userId, body);
  }

  @Post(':videoId/retry')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  retryProcessing(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('videoId') videoId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.retryProcessing(tenantId, videoId, actor.userId);
  }

  @Post(':videoId/captions')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  @UseInterceptors(FileInterceptor('file'))
  uploadCaptionTrack(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('videoId') videoId: string,
    @UploadedFile() file: Express.Multer.File,
    @Query('language') language = 'en',
    @Query('label') label = 'English',
  ) {
    if (!file) {
      throw new BadRequestException('WebVTT (.vtt) caption file is required');
    }
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.attachCaptionTrack(tenantId, videoId, actor.userId, {
      language,
      label,
      fileName: file.originalname,
      buffer: file.buffer,
    });
  }

  @Delete(':videoId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_DELETE)
  deleteVideo(
    @Param('videoId') videoId: string,
    @Query('force') force?: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.videoService.deleteVideo(tenantId, videoId, force === 'true');
  }

  @Post(':videoId/stream-token')
  @UseGuards(OptionalJwtAuthGuard, TenantGuard)
  refreshStreamToken(
    @CurrentActor() actor: AuthenticatedActor | undefined,
    @Param('videoId') videoId: string,
    @Body()
    body: { courseId?: string; lessonId?: string; preview?: string } = {},
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.refreshVideoPlaybackUrl({
      tenantId,
      actor,
      videoId,
      courseId: body.courseId,
      lessonId: body.lessonId,
      studioPreview: body.preview === 'studio',
    });
  }

  // Stateless HMAC-signed HLS delivery endpoints (do not depend on TenantGuard headers so native <video> / <track> tags succeed)
  @Get(':videoId/hls/master.m3u8')
  async getMasterPlaylist(
    @Param('videoId') videoId: string,
    @Query('pt') token: string,
    @Res() res: Response,
  ) {
    const playlist = await this.hlsDelivery.getSignedMasterManifest(
      videoId,
      token,
    );
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(playlist);
  }

  @Get(':videoId/hls/variant')
  async getVariantPlaylist(
    @Param('videoId') videoId: string,
    @Query('path') variantPath: string,
    @Query('pt') token: string,
    @Res() res: Response,
  ) {
    if (!variantPath) {
      throw new BadRequestException('Missing variant playlist path');
    }
    const playlist = await this.hlsDelivery.getSignedVariantManifest(
      videoId,
      variantPath,
      token,
    );
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(playlist);
  }

  @Get(':videoId/captions/:captionId.vtt')
  async getCaptionTrack(
    @Param('videoId') videoId: string,
    @Param('captionId') captionId: string,
    @Query('pt') token: string,
    @Res() res: Response,
  ) {
    const vtt = await this.hlsDelivery.getSignedCaptionText(
      videoId,
      captionId,
      token,
    );
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.send(vtt);
  }
}
