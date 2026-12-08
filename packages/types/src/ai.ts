import { z } from 'zod';
import { LessonType } from './course';
import { HEX_COLOR_REGEX } from './theme';

export enum AiProviderId {
  GEMINI = 'gemini',
  OPENAI = 'openai',
  ANTHROPIC = 'anthropic',
  XAI = 'xai',
  OPENAI_COMPATIBLE = 'openai-compatible',
}

export enum AiOperationType {
  GENERATE_TEXT = 'generate_text',
  GENERATE_STRUCTURED = 'generate_structured',
  EMBED = 'embed',
  COURSE_OUTLINE = 'course_outline',
  LESSON_QUIZ_SUMMARY = 'lesson_quiz_summary',
  THEME_COPY = 'theme_copy',
  CONNECTION_TEST = 'connection_test',
  TUTOR_ASK = 'tutor_ask',
}

export enum KnowledgeSourceType {
  ARTICLE = 'article',
  TRANSCRIPT = 'transcript',
  ASSIGNMENT = 'assignment',
  COURSE_OVERVIEW = 'course_overview',
  DOCUMENT = 'document',
}

export const AiProviderEntrySchema = z.object({
  provider: z.enum(AiProviderId),
  displayLabel: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(120),
  embeddingModel: z.string().trim().max(120).optional(),
  baseUrl: z.string().url().optional(),
  enabled: z.boolean().default(false),
});

export const UpdateAiProviderEntrySchema = AiProviderEntrySchema.extend({
  apiKey: z.string().trim().optional(),
  clearApiKey: z.boolean().optional(),
});

export const UpdateAiConfigInputSchema = z.object({
  enabled: z.boolean().default(false),
  activeProvider: z.enum(AiProviderId).default(AiProviderId.GEMINI),
  monthlyTokenLimit: z.number().int().min(1000).max(50_000_000).default(500_000),
  rateLimitPerMinute: z.number().int().min(1).max(600).default(30),
  providers: z.array(UpdateAiProviderEntrySchema).default([]),
});

export const TestAiConnectionInputSchema = z.object({
  provider: z.enum(AiProviderId),
});

export const GenerateCourseOutlineInputSchema = z.object({
  topic: z.string().trim().min(3).max(300),
  audience: z.string().trim().max(200).default('General learners'),
  domain: z.string().trim().max(120).default('Professional Education'),
  level: z.string().trim().max(40).default('intermediate'),
  moduleCount: z.number().int().min(1).max(10).default(4),
  lessonsPerModule: z.number().int().min(1).max(8).default(3),
  saveAsDraft: z.boolean().default(false),
});

export const GeneratedOutlineLessonSchema = z.object({
  title: z.string().min(1),
  type: z
    .enum([LessonType.ARTICLE, LessonType.VIDEO, LessonType.QUIZ, LessonType.ASSIGNMENT])
    .default(LessonType.ARTICLE),
  summary: z.string().min(1),
  durationMinutes: z.number().int().min(1).max(180).default(10),
});

export const GeneratedOutlineModuleSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  learningObjectives: z.array(z.string()).default([]),
  lessons: z.array(GeneratedOutlineLessonSchema).min(1),
});

export const GeneratedCourseOutlineSchema = z.object({
  title: z.string().min(2),
  subtitle: z.string().default(''),
  description: z.string().min(5),
  category: z.string().default('General'),
  tags: z.array(z.string()).default([]),
  modules: z.array(GeneratedOutlineModuleSchema).min(1),
});

export const GenerateQuizSummaryInputSchema = z.object({
  lessonTitle: z.string().trim().min(2).max(200),
  lessonContent: z.string().trim().min(20).max(20000),
  questionCount: z.number().int().min(1).max(10).default(4),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).default('intermediate'),
});

export const GeneratedQuizQuestionSchema = z.object({
  question: z.string().min(1),
  options: z.array(z.string().min(1)).min(2).max(6),
  correctIndex: z.number().int().min(0),
  explanation: z.string().min(1),
});

export const GeneratedQuizSummarySchema = z.object({
  summary: z.string().min(1),
  keyTakeaways: z.array(z.string().min(1)).min(1),
  questions: z.array(GeneratedQuizQuestionSchema).min(1),
});

export const SuggestThemeCopyInputSchema = z.object({
  academyDescription: z.string().trim().min(5).max(500),
  industry: z.string().trim().min(2).max(120),
  tone: z.string().trim().max(80).default('Modern, clear, and welcoming'),
});

export const SuggestedThemeCopySchema = z.object({
  brandTagline: z.string().min(1),
  primaryHex: z.string().regex(HEX_COLOR_REGEX).default('#2563eb'),
  accentHex: z.string().regex(HEX_COLOR_REGEX).default('#0ea5e9'),
  copyOverrides: z.record(z.string(), z.string()).default({}),
  heroHeadline: z.string().min(1),
  heroSubheadline: z.string().min(1),
});

export const IndexCourseInputSchema = z.object({
  courseId: z.string().min(1),
});

export const TutorHistoryMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
});

export const AskTutorInputSchema = z.object({
  courseId: z.string().min(1),
  lessonId: z.string().min(1).optional(),
  question: z.string().trim().min(2).max(1500),
  history: z.array(TutorHistoryMessageSchema).max(8).default([]),
});

export const TutorCitationSchema = z.object({
  lessonId: z.string(),
  lessonTitle: z.string(),
  courseId: z.string(),
  moduleId: z.string().optional(),
  sourceType: z.enum(KnowledgeSourceType),
  excerpt: z.string(),
  score: z.number(),
});

export const AskTutorResponseSchema = z.object({
  answer: z.string(),
  citations: z.array(TutorCitationSchema).default([]),
  provider: z.enum(AiProviderId),
  model: z.string(),
});

export interface AiProviderDescriptor {
  providerId: AiProviderId;
  name: string;
  description: string;
  defaultModel: string;
  defaultEmbeddingModel?: string;
  supportsEmbeddings: boolean;
  supportsCustomBaseUrl: boolean;
}

export type AiProviderEntry = z.infer<typeof AiProviderEntrySchema>;
export type UpdateAiConfigInput = z.infer<typeof UpdateAiConfigInputSchema>;
export type TestAiConnectionInput = z.infer<typeof TestAiConnectionInputSchema>;
export type GenerateCourseOutlineInput = z.infer<typeof GenerateCourseOutlineInputSchema>;
export type GeneratedCourseOutline = z.infer<typeof GeneratedCourseOutlineSchema>;
export type GenerateQuizSummaryInput = z.infer<typeof GenerateQuizSummaryInputSchema>;
export type GeneratedQuizSummary = z.infer<typeof GeneratedQuizSummarySchema>;
export type SuggestThemeCopyInput = z.infer<typeof SuggestThemeCopyInputSchema>;
export type SuggestedThemeCopy = z.infer<typeof SuggestedThemeCopySchema>;
export type IndexCourseInput = z.infer<typeof IndexCourseInputSchema>;
export type AskTutorInput = z.infer<typeof AskTutorInputSchema>;
export type TutorCitation = z.infer<typeof TutorCitationSchema>;
export type AskTutorResponse = z.infer<typeof AskTutorResponseSchema>;
