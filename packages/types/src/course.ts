export enum CourseType {
  FREE = 'free',
  PAID = 'paid',
}

export enum Platform {
  Youtube = 'youtube',
  Amazon = 'amazon',
}

export enum ChapterStatus {
  UNLOCK = 'unlock',
  LOCK = 'lock',
  UPCOMING = 'upcoming',
  LIVE = 'live',
}

export enum ChapterType {
  OPTIONAL = 'optional',
  MANDATORY = 'mandatory',
}

export enum VideoType {
  MP4 = 'mp4',
  HLS = 'hls',
  PNG = 'image/png',
}

export enum AccessType {
  CHAPTER = 'chapter',
  COURSE = 'course',
}

export interface CourseSummary {
  _id?: string;
  title: string;
  description: string;
  duration?: string;
  price: number;
  tags: string[];
  rating?: number;
  published: boolean;
  draft: boolean;
  total_enrollments: number;
  total_lessons: number;
  access_type: CourseType | string;
  thumbnail_url?: string;
}
