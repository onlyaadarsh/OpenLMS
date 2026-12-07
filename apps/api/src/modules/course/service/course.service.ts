import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CreateCourseDto } from '../dto/create-course.dto';
import { UpdateCourseDto } from '../dto/update-course.dto';
import { InjectModel } from '@nestjs/mongoose';
import { Course, CourseDocument } from '../schema/course.schema';
import { Model } from 'mongoose';
import { CreateChapterDto } from '../dto/create-chapter.dto';
import { CreateNotesDto } from '../dto/createNotes.dto';
import { StorageAdapter } from '../../common/service/Storage/interface/StorageAdapter';
import { Chapter } from '../schema/chapter.schema';
import { Video } from '../schema/video.schema';
import { AssetsService } from 'src/modules/common/module/assets/assets.service';
import { RequestContext } from 'src/modules/common/context/requestContext';

@Injectable()
export class CourseService {
  constructor(
    @InjectModel(Course.name) private readonly course: Model<CourseDocument>,
    @InjectModel(Video.name)
    @Inject(StorageAdapter)
    private readonly fileStorageService: StorageAdapter,
    private readonly logger: Logger,
    private readonly assetsService: AssetsService,
    private readonly context: RequestContext,
  ) {}

  async createCourse(userId: string, createCourseDto: CreateCourseDto) {
    try {
      const course = await this.course.create({
        ...createCourseDto,
        creator_id: userId,
      });
      if (course && course._id) {
        return {
          id: course._id,
          message: 'course Created',
          success: true,
          error: false,
        };
      }
    } catch (error) {
      throw error;
    }
  }

  async getMyCourses(user_id: string) {
    return this.course
      .find({ creator_id: user_id })
      .sort({ createdAt: -1 })
      .exec();
  }

  async getMyCourseById(user_id: string, course_id: string) {
    return this.course.findOne({
      _id: course_id,
      creator_id: user_id,
    });
  }

  async updateCourse(
    user_id: string,
    course_id: string,
    data: Partial<Course>,
  ) {
    return this.course.findOneAndUpdate(
      { _id: course_id, creator_id: user_id },
      { $set: data },
      { new: true },
    );
  }

  async addChapter({
    courseId,
    payload,
  }: {
    courseId: string;
    payload: CreateChapterDto;
  }) {
    try {
      const user = this.context.get('user'); // It's a request context.
      const video = await this.assetsService.getAssetById(
        payload?.video_id,
        user.id,
      );
      if (!video) {
        throw new BadRequestException('Video not found');
      }
      const chapter = {
        ...payload,
        videos: [
          {
            original_url: video.url,
            type: video.type,
            key: video.key,
          },
        ],
      };

      const chapterCreated = await this.course.findByIdAndUpdate(
        { _id: courseId },
        { $push: { chapters: chapter } },
      );

      if (chapterCreated && chapterCreated._id) {
        return {
          id: chapterCreated._id,
          message: 'Chapter created successful',
          success: true,
          error: false,
        };
      }
    } catch (error) {
      this.logger.error(error, 'chapter create error', 'Course message');
      throw error;
    }
  }

  // :TODO - need modification.
  async addLectureInChapter({
    chapterId,
    courseId,
  }: {
    chapterId: string;
    courseId: string;
  }) {
    try {
      const course = await this.course.findById(courseId);
      if (!course._id) throw new NotFoundException('Course not found');

      const chapter = course.chapters.find(
        (chapter) => String(chapter._id) === chapterId,
      );

      if (!chapter._id) {
        throw new NotFoundException('Chapter not found');
      }

      // chapter.videos.push(chapterVideo);

      await course.save();

      // const len = chapter.videos.length;

      // return {
      //   len,
      //   message: 'Video Course added',
      //   success: true,
      //   error: false,
      // };
    } catch (error) {
      console.log('err', error);
      throw new InternalServerErrorException('Something went wrong');
    }
  }

  async addNotesInChapter({
    notes,
    chapterId,
    courseId,
  }: {
    notes: CreateNotesDto;
    chapterId: string;
    courseId: string;
  }) {
    // const user = this.context.get('user');

    try {
      await this.course.updateOne(
        { _id: courseId, 'chapters._id': chapterId },
        { $push: { 'chapters.$.notes': notes } },
      );
    } catch (error) {
      console.log('error', error);
    }

    return {
      success: true,
      message: 'Notes save successful ',
      error: false,
    };
  }

  // :TODO - need to implement.
  async addCourseNotes({
    notes,
    courseId,
  }: {
    notes: CreateNotesDto;
    courseId: string;
  }) {
    try {
      const course = await this.course.findById(courseId);

      if (!course._id) throw new NotFoundException('Course not found ');

      // course.notes.push(notes);

      const notesAdded = await course.save();
      return {
        id: notesAdded.id,
        success: true,
        error: false,
        message: 'Notes created Successful ',
      };
    } catch (error) {
      throw error;
    }
  }

  async getSignedUrl(videoId) {
    this.fileStorageService.getSignedUploadUrl('', '');
  }

  findAll() {
    return this.course.find({});
  }

  async findOne(id: string) {
    if (!id) return false;
    const course = await this.course.findById(id);
    if (!course || !course._id) {
      throw new NotFoundException('course not founded');
    }
    return course;
  }

  update(id: number, updateCourseDto: UpdateCourseDto) {
    return `This action updates a #${id} course`;
  }

  remove(id: number) {
    return `This action removes a #${id} course`;
  }

  async getChapters(courseId: string) {
    try {
      if (!courseId) throw new NotFoundException('Course id not found');

      const course = await this.course
        .findById({ _id: courseId })
        .select('chapters');

      if (!course) throw new NotFoundException('Course not found');

      const chapters = course.chapters;

      if (!chapters.length)
        return {
          data: null,
          success: true,
          error: false,
          message: 'chapters not found. ',
        };

      return {
        data: chapters,
        success: true,
        error: false,
      };
    } catch (error) {
      this.logger.error(error);
      throw error;
    }
  }

  async getChapter(courseId: string, chapterId: string) {
    const chapters = await this.getChapters(courseId);

    if (!chapters.data) throw new NotFoundException('Chapter not found');

    const chapter = chapters.data.filter(
      (chapter: Chapter) => String(chapter._id) === chapterId,
    );

    return {
      data: chapter,
      success: true,
      error: false,
    };
  }
}
