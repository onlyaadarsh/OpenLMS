import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { z } from 'zod';
import {
  AiOperationType,
  AskTutorInput,
  AskTutorResponse,
  AskTutorResponseSchema,
  AuthenticatedActor,
  EnrollmentStatus,
  Permission,
  TutorCitation,
} from '@openlms/types';
import { CourseRepository } from 'src/modules/course/repository/course.repository';
import { EnrollmentRepository } from 'src/modules/enrollment/repository/enrollment.repository';
import { stripThinkingTags } from '../adapters/ai-provider.interface';
import { AiProviderRegistry } from '../adapters/ai-provider.registry';
import {
  VectorSearchMatch,
  VectorStoreAdapter,
} from '../rag/vector-store.interface';
import { AiRepository } from '../repository/ai.repository';
import { AiIndexerService } from './ai-indexer.service';
import { AiQuotaService } from './ai-quota.service';

const TutorStructuredOutputSchema = z.object({
  answer: z.string().min(1),
  citedIndexes: z.array(z.number().int().min(0)).default([]),
});

@Injectable()
export class AiTutorService {
  constructor(
    private readonly quotaService: AiQuotaService,
    private readonly registry: AiProviderRegistry,
    private readonly aiRepository: AiRepository,
    private readonly aiIndexerService: AiIndexerService,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly courseRepository: CourseRepository,
    @Inject(VectorStoreAdapter)
    private readonly vectorStore: VectorStoreAdapter,
  ) {}

  private isStaffActor(actor: AuthenticatedActor): boolean {
    const perms = actor.permissions || [];
    return (
      perms.includes(Permission.COURSE_UPDATE) ||
      perms.includes(Permission.COURSE_CREATE)
    );
  }

  private async resolveAllowedCourses(
    tenantId: string,
    actor: AuthenticatedActor,
    targetCourseId: string,
  ): Promise<string[]> {
    if (this.isStaffActor(actor)) {
      const course = await this.courseRepository.findByIdLean(
        tenantId,
        targetCourseId,
      );
      if (!course) {
        throw new ForbiddenException('Course not accessible in this workspace');
      }
      return [targetCourseId];
    }

    const activeEnrollment = await this.enrollmentRepository.findActiveEnrollment(
      tenantId,
      targetCourseId,
      actor.userId,
    );

    if (!activeEnrollment) {
      throw new ForbiddenException(
        'Enroll in this course to use the AI Study Tutor.',
      );
    }

    const allEnrollments =
      await this.enrollmentRepository.findUserEnrollmentsWithCourse(
        tenantId,
        actor.userId,
      );

    const enrolledIds = allEnrollments
      .filter(
        (en) =>
          en.status === EnrollmentStatus.ACTIVE ||
          en.status === EnrollmentStatus.COMPLETED,
      )
      .map((en) => {
        const courseRef = en.course_id as any;
        return courseRef?._id ? String(courseRef._id) : String(courseRef);
      })
      .filter(Boolean);

    if (!enrolledIds.includes(targetCourseId)) {
      enrolledIds.push(targetCourseId);
    }

    return Array.from(new Set(enrolledIds));
  }

  private buildExcerpt(content: string): string {
    const clean = String(content || '').trim();
    if (clean.length <= 220) return clean;
    return `${clean.slice(0, 217).trimEnd()}...`;
  }

  private mapCitations(
    matches: VectorSearchMatch[],
    citedIndexes: number[],
  ): TutorCitation[] {
    const uniqueValid = Array.from(
      new Set(
        (citedIndexes || []).filter((idx) => idx >= 0 && idx < matches.length),
      ),
    );

    const chosen =
      uniqueValid.length > 0
        ? uniqueValid.map((idx) => matches[idx])
        : matches.slice(0, Math.min(2, matches.length));

    const seenKeys = new Set<string>();
    const citations: TutorCitation[] = [];

    for (const match of chosen) {
      const dedupeKey = `${match.lessonId}:${match.sourceType}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      citations.push({
        lessonId: match.lessonId,
        lessonTitle: match.lessonTitle,
        courseId: match.courseId,
        moduleId: match.moduleId,
        sourceType: match.sourceType,
        excerpt: this.buildExcerpt(match.content),
        score: Number(match.score.toFixed(3)),
      });
    }

    return citations;
  }

  async askTutor(
    tenantId: string,
    actor: AuthenticatedActor,
    input: AskTutorInput,
  ): Promise<AskTutorResponse> {
    const allowedCourseIds = await this.resolveAllowedCourses(
      tenantId,
      actor,
      input.courseId,
    );

    const existingCount = await this.aiRepository.countChunksByCourse(
      tenantId,
      input.courseId,
    );
    if (existingCount === 0) {
      await this.aiIndexerService.indexCourse(tenantId, input.courseId);
    }

    const resolved = await this.quotaService.assertAllowedAndResolve(tenantId);
    const queryEmbedding = await this.aiIndexerService.embedQuery(
      tenantId,
      input.question,
    );

    const matches = await this.vectorStore.searchChunks({
      tenantId,
      allowedCourseIds,
      targetCourseId: input.courseId,
      currentLessonId: input.lessonId,
      queryText: input.question,
      queryEmbedding,
      limit: 6,
    });

    if (matches.length === 0) {
      return AskTutorResponseSchema.parse({
        answer:
          "I couldn't find indexed lesson notes or transcripts in this course for that question yet. Ask your instructor to add lesson notes or re-index the course content, or ask about another topic covered in your lessons.",
        citations: [],
        provider: resolved.provider,
        model: resolved.model,
      });
    }

    const adapter = this.registry.getAdapter(resolved.provider);
    const startedAt = Date.now();

    const numberedContext = matches
      .map(
        (m, idx) =>
          `[${idx}] Lesson: "${m.lessonTitle}" (${m.sourceType})\n${m.content}`,
      )
      .join('\n\n---\n\n');

    const historyText = (input.history || [])
      .slice(-6)
      .map((h) => `${h.role === 'user' ? 'Learner' : 'Tutor'}: ${h.content}`)
      .join('\n');

    const baseTutorInstructions = [
      'You are an encouraging, strictly grounded AI Study Tutor inside an online LMS course player.',
      'Answer the learner ONLY using facts present in the numbered course context excerpts below.',
      'Do NOT invent facts, code, or external policies not supported by the excerpts.',
      'If the excerpts only partially cover the question, answer what is covered and state clearly what is not mentioned in the indexed lessons.',
    ];
    const systemPrompt = [
      ...baseTutorInstructions,
      'Return valid JSON matching { "answer": string, "citedIndexes": number[] }, listing the exact 0-based excerpt indexes you relied on.',
    ].join(' ');

    const prompt = [
      historyText ? `Recent conversation:\n${historyText}\n` : '',
      `Indexed Course Context:\n${numberedContext}\n`,
      `Learner Question: ${input.question}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      let answerText: string;
      let citedIndexes: number[] = [];
      let responseModel = resolved.model;
      let usage = {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
      };

      try {
        const response = await adapter.generateStructured({
          systemPrompt,
          prompt,
          schema: TutorStructuredOutputSchema,
          model: resolved.model,
          apiKey: resolved.apiKey,
          baseUrl: resolved.baseUrl,
          temperature: 0.2,
        });
        answerText = response.data.answer;
        citedIndexes = response.data.citedIndexes;
        responseModel = response.model;
        usage = response.usage;
      } catch (structuredErr) {
        const message =
          structuredErr instanceof Error ? structuredErr.message : '';
        const isJsonFormattingFailure =
          structuredErr instanceof BadRequestException &&
          /JSON|structured output|reasoning/i.test(message);
        if (
          !isJsonFormattingFailure ||
          typeof adapter.generateText !== 'function'
        ) {
          throw structuredErr;
        }

        const plainSystemPrompt = [
          ...baseTutorInstructions,
          'Reply clearly in plain text or concise Markdown.',
        ].join(' ');

        const fallback = await adapter.generateText({
          systemPrompt: plainSystemPrompt,
          prompt,
          model: resolved.model,
          apiKey: resolved.apiKey,
          baseUrl: resolved.baseUrl,
          temperature: 0.2,
          maxTokens: 4096,
        });
        const cleanedFallback = stripThinkingTags(fallback.text);
        if (!cleanedFallback) {
          throw structuredErr;
        }
        answerText = cleanedFallback;
        responseModel = fallback.model;
        usage = fallback.usage;
      }

      await this.quotaService.recordUsage({
        tenantId,
        userId: actor.userId,
        provider: resolved.provider,
        model: responseModel,
        operation: AiOperationType.TUTOR_ASK,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        latencyMs: Date.now() - startedAt,
        status: 'success',
      });

      return AskTutorResponseSchema.parse({
        answer: answerText,
        citations: this.mapCitations(matches, citedIndexes),
        provider: resolved.provider,
        model: responseModel,
      });
    } catch (error) {
      await this.quotaService.recordUsage({
        tenantId,
        userId: actor.userId,
        provider: resolved.provider,
        model: resolved.model,
        operation: AiOperationType.TUTOR_ASK,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startedAt,
        status: 'error',
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
