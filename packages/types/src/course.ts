import { z } from 'zod';
import {
  VideoCaptionTrackSchema,
  VideoProcessingStatus,
} from './video';

export enum CourseAccessType {
  FREE = 'free',
  PAID = 'paid',
  INVITE_ONLY = 'invite_only',
}

export enum CoursePublishStatus {
  DRAFT = 'draft',
  IN_REVIEW = 'in_review',
  PUBLISHED = 'published',
  ARCHIVED = 'archived',
}

export enum CompletionRule {
  ALL_LESSONS = 'all_lessons',
  PERCENTAGE = 'percentage',
  PASSED_ASSESSMENTS = 'passed_assessments',
}

export enum ModuleStatus {
  UNLOCKED = 'unlocked',
  LOCKED = 'locked',
  DRIP_SCHEDULED = 'drip_scheduled',
  UPCOMING = 'upcoming',
}

export enum LessonType {
  VIDEO = 'video',
  ARTICLE = 'article',
  DOCUMENT = 'document',
  QUIZ = 'quiz',
  ASSIGNMENT = 'assignment',
  AUDIO = 'audio',
  LIVE = 'live',
  RICH = 'rich',
  CODING = 'coding',
}

export enum EnrollmentStatus {
  ACTIVE = 'active',
  COMPLETED = 'completed',
  REVOKED = 'revoked',
  EXPIRED = 'expired',
}

export enum LessonProgressStatus {
  NOT_STARTED = 'not_started',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
}

export const LessonResourceSchema = z.object({
  title: z.string().trim().min(1).max(120),
  kind: z.enum(['downloadable', 'link']),
  urlOrKey: z.string().trim().min(1).max(500),
});

export enum CodingLanguage {
  JAVASCRIPT = 'javascript',
  TYPESCRIPT = 'typescript',
  PYTHON = 'python',
  SQL = 'sql',
}

export const CodingTestCaseSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  inputJson: z.string().trim().default('[]'),
  expectedJson: z.string().trim().default('null'),
  isHidden: z.boolean().default(false),
});

export const InlineQuizQuestionSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().trim().min(2).max(1000),
  options: z.array(z.string().trim().min(1).max(400)).min(2).max(6),
  correctIndex: z.number().int().min(0).max(5),
  explanation: z.string().trim().max(1000).optional(),
});

export const LessonContentBlockSchema = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('heading'),
    title: z.string().trim().min(1).max(200),
    subtitle: z.string().trim().max(400).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('text'),
    title: z.string().trim().max(200).optional(),
    markdown: z.string().max(100000).default(''),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('callout'),
    tone: z.enum(['info', 'tip', 'warning']).default('info'),
    title: z.string().trim().max(200).optional(),
    body: z.string().trim().min(1).max(4000),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('image'),
    title: z.string().trim().max(200).optional(),
    assetKey: z.string().trim().max(500).optional(),
    imageUrl: z.string().trim().max(1000).optional(),
    signedUrl: z.string().trim().max(2000).optional(),
    caption: z.string().trim().max(400).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('video'),
    title: z.string().trim().max(200).optional(),
    videoAssetId: z.string().trim().max(120).optional(),
    assetKey: z.string().trim().max(500).optional(),
    externalUrl: z.string().trim().max(1000).optional(),
    signedUrl: z.string().trim().max(2000).optional(),
    hlsStreamUrl: z.string().trim().max(2000).optional(),
    posterSignedUrl: z.string().trim().max(2000).optional(),
    thumbnailVttUrl: z.string().trim().max(2000).optional(),
    playbackStatus: z.enum(VideoProcessingStatus).optional(),
    captions: z.array(VideoCaptionTrackSchema).optional(),
    transcript: z.string().max(100000).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('document'),
    title: z.string().trim().max(200).optional(),
    assetKey: z.string().trim().max(500).optional(),
    fileUrl: z.string().trim().max(1000).optional(),
    signedUrl: z.string().trim().max(2000).optional(),
    fileName: z.string().trim().max(200).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('quiz'),
    title: z.string().trim().max(200).default('Knowledge Check'),
    passingScorePercent: z.number().min(0).max(100).default(70),
    questions: z.array(InlineQuizQuestionSchema).min(1).max(25),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('coding'),
    title: z.string().trim().min(1).max(200),
    language: z.enum(CodingLanguage).default(CodingLanguage.JAVASCRIPT),
    promptMarkdown: z.string().trim().min(1).max(20000),
    functionName: z.string().trim().max(80).default('solve'),
    starterCode: z.string().max(40000).default('function solve() {\n  return null;\n}'),
    solutionHint: z.string().trim().max(2000).optional(),
    testCases: z.array(CodingTestCaseSchema).min(1).max(30),
  }),
]);

export const LessonContentSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal(LessonType.VIDEO),
    subtitle: z.string().trim().max(400).optional(),
    bannerImageKey: z.string().trim().max(500).optional(),
    bannerImageUrl: z.string().trim().max(1000).optional(),
    videoAssetId: z.string().trim().max(120).optional(),
    assetKey: z.string().trim().max(500).optional(),
    externalUrl: z.string().trim().max(500).optional(),
    hlsStreamUrl: z.string().trim().max(2000).optional(),
    posterSignedUrl: z.string().trim().max(2000).optional(),
    thumbnailVttUrl: z.string().trim().max(2000).optional(),
    playbackStatus: z.enum(VideoProcessingStatus).optional(),
    captions: z.array(VideoCaptionTrackSchema).optional(),
    captionsUrl: z.string().trim().max(500).optional(),
    transcript: z.string().max(100000).optional(),
    blocks: z.array(LessonContentBlockSchema).optional(),
  }),
  z.object({
    type: z.literal(LessonType.ARTICLE),
    subtitle: z.string().trim().max(400).optional(),
    bannerImageKey: z.string().trim().max(500).optional(),
    bannerImageUrl: z.string().trim().max(1000).optional(),
    markdown: z.string().max(100000).default(''),
    blocks: z.array(LessonContentBlockSchema).optional(),
  }),
  z.object({
    type: z.literal(LessonType.RICH),
    subtitle: z.string().trim().max(400).optional(),
    summary: z.string().trim().max(4000).optional(),
    bannerImageKey: z.string().trim().max(500).optional(),
    bannerImageUrl: z.string().trim().max(1000).optional(),
    transcript: z.string().max(100000).optional(),
    blocks: z.array(LessonContentBlockSchema).default([]),
  }),
  z.object({
    type: z.literal(LessonType.CODING),
    subtitle: z.string().trim().max(400).optional(),
    bannerImageKey: z.string().trim().max(500).optional(),
    bannerImageUrl: z.string().trim().max(1000).optional(),
    language: z.enum(CodingLanguage).default(CodingLanguage.JAVASCRIPT),
    promptMarkdown: z.string().trim().min(1).max(20000),
    functionName: z.string().trim().max(80).default('solve'),
    starterCode: z.string().max(40000).default('function solve() {\n  return null;\n}'),
    solutionHint: z.string().trim().max(2000).optional(),
    testCases: z.array(CodingTestCaseSchema).min(1).max(30),
    blocks: z.array(LessonContentBlockSchema).optional(),
  }),
  z.object({
    type: z.literal(LessonType.DOCUMENT),
    subtitle: z.string().trim().max(400).optional(),
    assetKey: z.string().trim().min(1).max(500),
    fileName: z.string().trim().max(200).optional(),
  }),
  z.object({
    type: z.literal(LessonType.QUIZ),
    quizId: z.string().trim().min(1),
    passingScorePercent: z.number().min(0).max(100).default(70),
  }),
  z.object({
    type: z.literal(LessonType.ASSIGNMENT),
    promptMarkdown: z.string().min(1).max(20000),
    maxScore: z.number().positive().default(100),
  }),
  z.object({
    type: z.literal(LessonType.AUDIO),
    assetKey: z.string().trim().max(500).optional(),
    externalUrl: z.string().trim().max(500).optional(),
    transcript: z.string().max(100000).optional(),
  }),
  z.object({
    type: z.literal(LessonType.LIVE),
    meetingUrl: z.string().trim().max(500).optional(),
    startsAt: z.string().optional(),
    recordingUrl: z.string().trim().max(500).optional(),
  }),
]);

export const CreateCourseSchema = z.object({
  title: z.string().trim().min(2).max(200),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be URL-safe kebab-case')
    .optional(),
  subtitle: z.string().trim().max(260).optional(),
  description: z.string().trim().min(5).max(10000),
  category: z.string().trim().max(80).default('General'),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  level: z.string().trim().max(40).default('all_levels'),
  language: z.string().trim().max(20).default('en'),
  accessType: z.enum(CourseAccessType).default(CourseAccessType.FREE),
  price: z.number().min(0).default(0),
  currency: z.string().trim().toUpperCase().length(3).default('USD'),
  currencyPrices: z.record(z.string().length(3), z.number().min(0)).optional(),
  thumbnailUrl: z.string().trim().max(500).optional(),
  promoVideoUrl: z.string().trim().max(500).optional(),
  completionRule: z.enum(CompletionRule).default(CompletionRule.ALL_LESSONS),
  certificateEnabled: z.boolean().default(true),
});

export const UpdateCourseSchema = CreateCourseSchema.partial().extend({
  status: z.enum(CoursePublishStatus).optional(),
});

export const CreateModuleSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).default(''),
  sequence: z.number().int().min(0).optional(),
  status: z.enum(ModuleStatus).default(ModuleStatus.UNLOCKED),
  dripDays: z.number().int().min(0).optional(),
  isFreePreview: z.boolean().default(false),
});

export const CreateLessonSchema = z.object({
  title: z.string().trim().min(1).max(200),
  sequence: z.number().int().min(0).optional(),
  durationSeconds: z.number().int().min(0).default(0),
  isPreview: z.boolean().default(false),
  isMandatory: z.boolean().default(true),
  content: LessonContentSchema,
  resources: z.array(LessonResourceSchema).max(20).default([]),
});

export const ReorderCurriculumSchema = z.object({
  orderedIds: z.array(z.string().trim().min(1)).min(1),
});

export type CodingTestCase = z.infer<typeof CodingTestCaseSchema>;
export type InlineQuizQuestion = z.infer<typeof InlineQuizQuestionSchema>;
export type LessonContentBlock = z.infer<typeof LessonContentBlockSchema>;
export type LessonResource = z.infer<typeof LessonResourceSchema>;
export type LessonContent = z.infer<typeof LessonContentSchema>;
export type CreateCourseInput = z.infer<typeof CreateCourseSchema>;
export type UpdateCourseInput = z.infer<typeof UpdateCourseSchema>;
export type CreateModuleInput = z.infer<typeof CreateModuleSchema>;
export type CreateLessonInput = z.infer<typeof CreateLessonSchema>;
export type ReorderCurriculumInput = z.infer<typeof ReorderCurriculumSchema>;

export interface CourseSummary {
  _id?: string;
  id?: string;
  tenantId?: string;
  slug?: string;
  title: string;
  subtitle?: string;
  description: string;
  category?: string;
  duration?: string;
  price: number;
  currency?: string;
  tags: string[];
  rating?: number;
  published: boolean;
  draft: boolean;
  status?: CoursePublishStatus;
  total_enrollments: number;
  total_lessons: number;
  access_type: CourseAccessType | CourseType | string;
  thumbnail_url?: string;
}

export interface ModuleSummary {
  id: string;
  tenantId: string;
  courseId: string;
  title: string;
  description: string;
  sequence: number;
  status: ModuleStatus;
  isFreePreview: boolean;
}

export interface LessonSummary {
  id: string;
  tenantId: string;
  courseId: string;
  moduleId: string;
  title: string;
  sequence: number;
  type: LessonType;
  durationSeconds: number;
  isPreview: boolean;
  isMandatory: boolean;
  content: LessonContent;
  resources: LessonResource[];
}

export interface EnrollmentSummary {
  id: string;
  tenantId: string;
  courseId: string;
  userId: string;
  status: EnrollmentStatus;
  progressPercent: number;
  completedLessonsCount: number;
  enrolledAt: string;
  completedAt?: string;
}

export interface LessonProgressSummary {
  id: string;
  enrollmentId: string;
  lessonId: string;
  status: LessonProgressStatus;
  watchPositionSeconds: number;
  completedAt?: string;
}

export interface CertificateSummary {
  id: string;
  tenantId: string;
  courseId: string;
  userId: string;
  credentialId: string;
  recipientName: string;
  courseTitle: string;
  issuedAt: string;
}

/**
 * Legacy compatibility exports retained while migrating apps/api course modules.
 */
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
