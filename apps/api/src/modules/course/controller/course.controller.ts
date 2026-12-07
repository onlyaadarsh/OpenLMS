import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Patch,
  Req,
  UseGuards,
  Inject,
  Res,
  BadRequestException,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { CourseService } from '../service/course.service';
import { Permission } from 'src/modules/common/rbac/rbac';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { CreateCourseDto } from '../dto/create-course.dto';
import { UpdateCourseDto } from '../dto/update-course.dto';
import { CreateChapterDto } from '../dto/create-chapter.dto';
import { StorageAdapter } from 'src/modules/common/service/Storage/interface/StorageAdapter';
import { AssetsService } from 'src/modules/common/module/assets/assets.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { CreateNotesDto } from '../dto/createNotes.dto';

@Controller('course')
@UseGuards(JwtAuthGuard)
export class CourseController {
  constructor(
    private readonly courseService: CourseService,
    private readonly assetsService: AssetsService,
    @Inject(StorageAdapter) private readonly fileStorageService: StorageAdapter,
  ) {}

  @Post('create')
  @RequirePermissions(Permission.COURSE_CREATE)
  async create(@Req() req, @Body() body: CreateCourseDto) {
    return this.courseService.createCourse(req.user.id, body);
  }

  @Post('add-chapter/:courseId')
  @RequirePermissions(Permission.COURSE_CREATE)
  async addChapter(
    @Param('courseId') courseId: string,
    @Body() body: CreateChapterDto,
  ) {
    return this.courseService.addChapter({ courseId, payload: body });
  }

  @Get('')
  async getMyCourses(@Req() req) {
    return this.courseService.getMyCourses(req.user.id);
  }

  @Get('chapters/:courseId')
  async getMyCourse(@Req() req, @Param('courseId') courseId: string) {
    return this.courseService.getChapters(courseId);
  }

  @Patch('my/:id')
  async updateMyCourse(
    @Req() req,
    @Param('id') id: string,
    @Body() body: UpdateCourseDto,
  ) {
    return this.courseService.updateCourse(req.user.id, id, body);
  }

  @Post('get-signed-url')
  async getSignedUploadUrl(@Body() body: any) {
    const { fileName, contentType } = body;
    if (!fileName || !contentType)
      throw new BadRequestException('fileName and contentType are required');

    const { uploadUrl, publicUrl, key } =
      await this.fileStorageService.getSignedUploadUrl(fileName, contentType);
    return { status: 200, data: { uploadUrl, publicUrl, key } };
  }

  // in multer how i get file
  @Post('upload-file')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(@UploadedFile() file: Express.Multer.File, @Req() req) {
    if (!file) throw new BadRequestException('file is required');
    // upload to the local storage for development purpose
    const { url, filename } = await this.fileStorageService.uploadFile(file);
    const asset = await this.assetsService.createAssetsRecord({
      name: filename,
      url,
      storage: 'temporary',
      size: file.size,
      type: file.mimetype,
      key: 'temporary',
      userId: req.user.id,
    });
    return { status: 200, data: asset };
  }

  @Post('upload-completed')
  async uploadCompleted(@Req() req, @Body() body: any) {
    const { fileName, url, storage, size, type, key } = body;
    const asset = await this.assetsService.createAssetsRecord({
      name: fileName,
      url,
      storage,
      size,
      type,
      key,
      userId: req.user.id,
    });
    return { status: 200, data: asset };
  }

  @Post('add-notes/:courseId/:chapterId')
  async addNotesToChapter(
    @Body() notes: CreateNotesDto,
    @Param('courseId') courseId: string,
    @Param('chapterId') chapterId: string,
  ) {
    if (!courseId || !chapterId)
      throw new BadRequestException('Invalid request');

    return await this.courseService.addNotesInChapter({
      notes,
      chapterId,
      courseId,
    });
  }
}
