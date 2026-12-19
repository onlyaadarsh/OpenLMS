import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import {
  AiOperationType,
  AiProviderId,
  CompletionRule,
  CourseAccessType,
  GenerateCourseOutlineInput,
  GeneratedCourseOutline,
  GeneratedCourseOutlineSchema,
  GeneratedQuizSummary,
  GeneratedQuizSummarySchema,
  GenerateQuizSummaryInput,
  LessonContent,
  LessonType,
  ModuleStatus,
  SuggestedThemeCopy,
  SuggestedThemeCopySchema,
  SuggestThemeCopyInput,
} from '@openlms/types';
import { CourseService } from 'src/modules/course/service/course.service';
import { AiProviderRegistry } from '../adapters/ai-provider.registry';
import { AiRepository } from '../repository/ai.repository';
import { AiQuotaService } from './ai-quota.service';

@Injectable()
export class AiCopilotService {
  constructor(
    private readonly quotaService: AiQuotaService,
    private readonly registry: AiProviderRegistry,
    private readonly aiRepository: AiRepository,
    private readonly courseService: CourseService,
  ) {}

  private async runStructuredOperation<T>(params: {
    tenantId: string;
    userId: string;
    operation: AiOperationType;
    systemPrompt: string;
    prompt: string;
    schema: z.ZodType<T>;
    providerOverride?: AiProviderId;
    bypassEnabledCheck?: boolean;
  }) {
    const resolved = await this.quotaService.assertAllowedAndResolve(
      params.tenantId,
      params.providerOverride,
      { bypassEnabledCheck: params.bypassEnabledCheck },
    );
    const adapter = this.registry.getAdapter(resolved.provider);
    const startedAt = Date.now();

    try {
      const response = await adapter.generateStructured({
        systemPrompt: params.systemPrompt,
        prompt: params.prompt,
        schema: params.schema,
        model: resolved.model,
        apiKey: resolved.apiKey,
        baseUrl: resolved.baseUrl,
      });

      await this.quotaService.recordUsage({
        tenantId: params.tenantId,
        userId: params.userId,
        provider: resolved.provider,
        model: response.model,
        operation: params.operation,
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        totalTokens: response.usage.totalTokens,
        latencyMs: Date.now() - startedAt,
        status: 'success',
      });

      return {
        data: response.data,
        provider: resolved.provider,
        model: response.model,
        usage: response.usage,
      };
    } catch (err) {
      await this.quotaService.recordUsage({
        tenantId: params.tenantId,
        userId: params.userId,
        provider: resolved.provider,
        model: resolved.model,
        operation: params.operation,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startedAt,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'AI invocation failed',
      });
      throw err;
    }
  }

  async testConnection(
    tenantId: string,
    userId: string,
    provider: AiProviderId,
  ): Promise<{ ok: boolean; model: string; message: string }> {
    const resolved = await this.quotaService.assertAllowedAndResolve(
      tenantId,
      provider,
      { bypassEnabledCheck: true },
    );
    const adapter = this.registry.getAdapter(provider);
    const startedAt = Date.now();

    try {
      const res = await adapter.generateText({
        prompt: 'Reply with OK.',
        model: resolved.model,
        apiKey: resolved.apiKey,
        baseUrl: resolved.baseUrl,
        maxTokens: 16,
        temperature: 0,
      });

      await this.quotaService.recordUsage({
        tenantId,
        userId,
        provider,
        model: res.model,
        operation: AiOperationType.CONNECTION_TEST,
        promptTokens: res.usage.promptTokens,
        completionTokens: res.usage.completionTokens,
        totalTokens: res.usage.totalTokens,
        latencyMs: Date.now() - startedAt,
        status: 'success',
      });

      return {
        ok: true,
        model: res.model,
        message: `${adapter.descriptor.name} (${res.model}) responded in ${Date.now() - startedAt}ms.`,
      };
    } catch (err) {
      return {
        ok: false,
        model: resolved.model,
        message:
          err instanceof Error ? err.message : 'AI connection test failed',
      };
    }
  }

  async getUsageSummary(
    tenantId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(params.limit) || 10)),
    );

    const [monthlyTokensUsed, paginated] = await Promise.all([
      this.quotaService.getMonthlyTokensUsed(tenantId),
      typeof this.aiRepository.listUsageLogsPaginated === 'function'
        ? this.aiRepository.listUsageLogsPaginated(tenantId, { page, limit })
        : this.aiRepository.listRecentUsageLogs(tenantId, limit).then((items) => ({
            items,
            total: items.length,
            page,
            limit,
            totalPages: 1,
          })),
    ]);

    return {
      monthlyTokensUsed,
      logs: paginated.items,
      pagination: {
        total: paginated.total,
        page: paginated.page,
        limit: paginated.limit,
        totalPages: paginated.totalPages,
      },
    };
  }

  private buildDraftLessonContent(lesson: {
    type: LessonType;
    summary: string;
  }): LessonContent {
    if (lesson.type === LessonType.ASSIGNMENT) {
      return {
        type: LessonType.ASSIGNMENT,
        promptMarkdown: lesson.summary,
        maxScore: 100,
      };
    }
    if (lesson.type === LessonType.VIDEO) {
      return {
        type: LessonType.VIDEO,
        transcript: lesson.summary,
      };
    }
    return {
      type: LessonType.ARTICLE,
      markdown: `## Key Focus\n\n${lesson.summary}`,
    };
  }

  async generateCourseOutline(
    tenantId: string,
    userId: string,
    input: GenerateCourseOutlineInput,
  ): Promise<{
    outline: GeneratedCourseOutline;
    provider: AiProviderId;
    model: string;
    savedCourseId?: string;
    savedCourseSlug?: string;
  }> {
    const systemPrompt =
      'You are an expert curriculum designer for any subject domain (business, healthcare, hospitality, design, humanities, or engineering). Return clean JSON only.';
    const prompt = `Design a complete structured course outline as JSON matching:
{
  "title": string,
  "subtitle": string,
  "description": string,
  "category": string,
  "tags": string[],
  "modules": [
    {
      "title": string,
      "description": string,
      "learningObjectives": string[],
      "lessons": [
        {
          "title": string,
          "type": "article" | "video" | "assignment",
          "summary": string,
          "durationMinutes": number
        }
      ]
    }
  ]
}
Topic: "${input.topic}"
Domain: "${input.domain}"
Target Audience: "${input.audience}"
Level: "${input.level}"
Exact module count: ${input.moduleCount}
Lessons per module: ${input.lessonsPerModule}`;

    const result = await this.runStructuredOperation({
      tenantId,
      userId,
      operation: AiOperationType.COURSE_OUTLINE,
      systemPrompt,
      prompt,
      schema: GeneratedCourseOutlineSchema,
    });

    if (!input.saveAsDraft) {
      return {
        outline: result.data,
        provider: result.provider,
        model: result.model,
      };
    }

    const createdCourse = await this.courseService.createCourse(tenantId, userId, {
      title: result.data.title,
      subtitle: result.data.subtitle,
      description: result.data.description,
      category: result.data.category || input.domain,
      tags: result.data.tags.slice(0, 10),
      level: input.level,
      language: 'en',
      accessType: CourseAccessType.FREE,
      price: 0,
      currency: 'USD',
      completionRule: CompletionRule.ALL_LESSONS,
      certificateEnabled: true,
    });

    const courseId = String(createdCourse._id);
    for (let mIdx = 0; mIdx < result.data.modules.length; mIdx += 1) {
      const mod = result.data.modules[mIdx];
      const createdMod = await this.courseService.addModule(tenantId, courseId, {
        title: mod.title,
        description: mod.description,
        sequence: mIdx,
        status: ModuleStatus.UNLOCKED,
        isFreePreview: mIdx === 0,
      });

      const moduleId = String(createdMod._id);
      for (let lIdx = 0; lIdx < mod.lessons.length; lIdx += 1) {
        const lesson = mod.lessons[lIdx];
        const safeType =
          lesson.type === LessonType.QUIZ ? LessonType.ARTICLE : lesson.type;

        await this.courseService.addLesson(tenantId, courseId, moduleId, {
          title: lesson.title,
          sequence: lIdx,
          durationSeconds: Math.max(60, lesson.durationMinutes * 60),
          isPreview: mIdx === 0 && lIdx === 0,
          isMandatory: true,
          content: this.buildDraftLessonContent({
            type: safeType,
            summary: lesson.summary,
          }),
          resources: [],
        });
      }
    }

    return {
      outline: result.data,
      provider: result.provider,
      model: result.model,
      savedCourseId: courseId,
      savedCourseSlug: createdCourse.slug,
    };
  }

  async generateQuizAndSummary(
    tenantId: string,
    userId: string,
    input: GenerateQuizSummaryInput,
  ): Promise<{
    result: GeneratedQuizSummary;
    provider: AiProviderId;
    model: string;
  }> {
    const prompt = `From the lesson below, produce a concise summary, key takeaways, and ${input.questionCount} ${input.difficulty} multiple-choice quiz questions in strict JSON:
{
  "summary": string,
  "keyTakeaways": string[],
  "questions": [
    {
      "question": string,
      "options": string[],
      "correctIndex": number,
      "explanation": string
    }
  ]
}
Lesson Title: "${input.lessonTitle}"
Lesson Content:
${input.lessonContent.slice(0, 12000)}`;

    const res = await this.runStructuredOperation({
      tenantId,
      userId,
      operation: AiOperationType.LESSON_QUIZ_SUMMARY,
      systemPrompt:
        'You are an instructional designer generating clear assessments grounded strictly in the provided lesson content.',
      prompt,
      schema: GeneratedQuizSummarySchema,
    });

    const sanitizedQuestions = res.data.questions.map((q) => ({
      ...q,
      correctIndex: Math.min(q.correctIndex, Math.max(0, q.options.length - 1)),
    }));

    return {
      result: { ...res.data, questions: sanitizedQuestions },
      provider: res.provider,
      model: res.model,
    };
  }

  async suggestThemeAndCopy(
    tenantId: string,
    userId: string,
    input: SuggestThemeCopyInput,
  ): Promise<{
    suggestion: SuggestedThemeCopy;
    provider: AiProviderId;
    model: string;
  }> {
    const prompt = `Suggest white-label brand copy and accessible hex colors (#RRGGBB) for an academy:
{
  "brandTagline": string,
  "primaryHex": "#RRGGBB",
  "accentHex": "#RRGGBB",
  "heroHeadline": string,
  "heroSubheadline": string,
  "copyOverrides": {
    "course.singular": string,
    "course.plural": string,
    "chapter.singular": string,
    "lesson.singular": string,
    "cta.enroll": string,
    "certificate.title": string
  }
}
Industry: "${input.industry}"
Tone: "${input.tone}"
Description: "${input.academyDescription}"`;

    const res = await this.runStructuredOperation({
      tenantId,
      userId,
      operation: AiOperationType.THEME_COPY,
      systemPrompt:
        'You are a white-label brand & UX copywriter for education platforms. Return strict JSON only.',
      prompt,
      schema: SuggestedThemeCopySchema,
    });

    return {
      suggestion: res.data,
      provider: res.provider,
      model: res.model,
    };
  }
}
