import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AiProviderId, KnowledgeSourceType } from '@openlms/types';
import { CourseRepository } from 'src/modules/course/repository/course.repository';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { AiProviderRegistry } from '../adapters/ai-provider.registry';
import {
  chunkText,
  extractLessonTextSegments,
  normalizePlainText,
} from '../rag/text-chunker';
import { AiRepository } from '../repository/ai.repository';
import { KnowledgeChunk } from '../schemas/knowledge-chunk.schema';
import { AiConfigService } from './ai-config.service';

interface EmbeddingCredential {
  provider: AiProviderId;
  model?: string;
  apiKey: string;
  baseUrl?: string;
}

export interface CourseIndexResult {
  courseId: string;
  lessonsProcessed: number;
  chunksStored: number;
  embeddingsGenerated: boolean;
  embeddingModel?: string;
}

@Injectable()
export class AiIndexerService {
  private readonly logger = new Logger(AiIndexerService.name);
  private readonly unsupportedEmbeddingsUntil = new Map<string, number>();

  constructor(
    private readonly aiRepository: AiRepository,
    private readonly courseRepository: CourseRepository,
    private readonly aiConfigService: AiConfigService,
    private readonly registry: AiProviderRegistry,
    private readonly cryptoService: CredentialEncryptionService,
  ) {}

  private async resolveEmbeddingCandidates(
    tenantId: string,
  ): Promise<EmbeddingCredential[]> {
    const config = await this.aiConfigService.getStoredConfigCached(tenantId);
    if (config && !config.enabled) {
      return [];
    }

    const order: AiProviderId[] = [];
    if (config?.active_provider) {
      order.push(config.active_provider);
    }
    for (const provider of [
      AiProviderId.GEMINI,
      AiProviderId.OPENAI,
      AiProviderId.OPENAI_COMPATIBLE,
    ]) {
      if (!order.includes(provider)) {
        order.push(provider);
      }
    }

    const resolved: EmbeddingCredential[] = [];
    for (const provider of order) {
      const adapter = this.registry.getAdapter(provider);
      if (!adapter.descriptor.supportsEmbeddings) continue;

      const entry = (config?.providers || []).find(
        (p) => p.provider === provider,
      );
      if (config && entry && entry.enabled === false && provider !== config.active_provider) {
        continue;
      }

      const decrypted = entry?.encrypted_api_key
        ? this.cryptoService.decryptString(entry.encrypted_api_key)
        : '';
      const apiKey =
        decrypted || this.aiConfigService.getPlatformFallbackKey(provider) || '';

      if (!apiKey && provider !== AiProviderId.OPENAI_COMPATIBLE) {
        continue;
      }

      resolved.push({
        provider,
        model: entry?.embedding_model || adapter.descriptor.defaultEmbeddingModel,
        apiKey,
        baseUrl: entry?.base_url,
      });
    }

    return resolved;
  }

  private async generateVectorsSafe(
    tenantId: string,
    texts: string[],
  ): Promise<{ vectors: number[][]; model?: string }> {
    if (texts.length === 0) return { vectors: [] };
    const candidates = await this.resolveEmbeddingCandidates(tenantId);
    if (candidates.length === 0) return { vectors: [] };

    const now = Date.now();
    for (const cred of candidates) {
      const cacheKey = `${tenantId}:${cred.provider}:${cred.baseUrl || ''}:${cred.model || ''}`;
      const blockedUntil = this.unsupportedEmbeddingsUntil.get(cacheKey);
      if (blockedUntil && now < blockedUntil) {
        continue;
      }

      try {
        const adapter = this.registry.getAdapter(cred.provider);
        const result = await adapter.embedTexts({
          texts,
          model: cred.model,
          apiKey: cred.apiKey,
          baseUrl: cred.baseUrl,
        });
        this.unsupportedEmbeddingsUntil.delete(cacheKey);
        return {
          vectors: result.vectors || [],
          model: result.model || cred.model,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/unsupported|not support|404|405/i.test(message)) {
          this.unsupportedEmbeddingsUntil.set(cacheKey, now + 5 * 60_000);
        }
        this.logger.warn(
          `Embedding generation skipped for tenant ${tenantId} (${cred.provider}): ${message}`,
        );
      }
    }

    return { vectors: [] };
  }

  async embedQuery(
    tenantId: string,
    queryText: string,
  ): Promise<number[] | undefined> {
    const trimmed = normalizePlainText(queryText);
    if (!trimmed) return undefined;
    const { vectors } = await this.generateVectorsSafe(tenantId, [trimmed]);
    return vectors[0]?.length ? vectors[0] : undefined;
  }

  async indexLesson(
    tenantId: string,
    courseId: string,
    lesson: {
      _id: Types.ObjectId | string;
      module_id?: Types.ObjectId | string;
      title?: string;
      type?: string;
      content?: Record<string, any>;
    },
  ): Promise<{ chunksStored: number; embeddingsGenerated: boolean; embeddingModel?: string }> {
    const lessonId = String(lesson._id);
    const segments = extractLessonTextSegments(lesson);

    const pendingChunks: Array<{
      sourceType: KnowledgeSourceType;
      chunkIndex: number;
      content: string;
    }> = [];

    for (const segment of segments) {
      const slices = chunkText(segment.text);
      for (const slice of slices) {
        pendingChunks.push({
          sourceType: segment.sourceType,
          chunkIndex: pendingChunks.length,
          content: slice,
        });
      }
    }

    if (pendingChunks.length === 0) {
      await this.aiRepository.deleteChunksByLesson(tenantId, courseId, lessonId);
      return { chunksStored: 0, embeddingsGenerated: false };
    }

    const { vectors, model: embeddingModel } = await this.generateVectorsSafe(
      tenantId,
      pendingChunks.map((item) => item.content),
    );

    const tenantOid = new Types.ObjectId(tenantId);
    const courseOid = new Types.ObjectId(courseId);
    const lessonOid = new Types.ObjectId(lessonId);
    const moduleOid =
      lesson.module_id && Types.ObjectId.isValid(String(lesson.module_id))
        ? new Types.ObjectId(String(lesson.module_id))
        : undefined;

    const docs: Array<Partial<KnowledgeChunk>> = pendingChunks.map(
      (chunk, index) => ({
        tenant_id: tenantOid,
        course_id: courseOid,
        module_id: moduleOid,
        lesson_id: lessonOid,
        lesson_title: lesson.title || 'Untitled Lesson',
        source_type: chunk.sourceType,
        chunk_index: chunk.chunkIndex,
        content: chunk.content,
        tokens_estimate: Math.max(1, Math.ceil(chunk.content.length / 4)),
        embedding: vectors[index] || [],
        embedding_model: vectors[index]?.length ? embeddingModel : undefined,
      }),
    );

    await this.aiRepository.replaceSourceChunks(tenantId, courseId, lessonId, docs);

    return {
      chunksStored: docs.length,
      embeddingsGenerated: vectors.length === docs.length && vectors[0]?.length > 0,
      embeddingModel,
    };
  }

  async indexLessonById(
    tenantId: string,
    courseId: string,
    lessonId: string,
  ): Promise<void> {
    try {
      const lesson = await this.courseRepository.findLessonById(
        tenantId,
        courseId,
        lessonId,
      );
      if (!lesson) {
        await this.aiRepository.deleteChunksByLesson(tenantId, courseId, lessonId);
        return;
      }
      await this.indexLesson(tenantId, courseId, lesson as any);
    } catch (error) {
      this.logger.warn(
        `Non-blocking lesson index failed for lesson ${lessonId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async removeLessonChunks(
    tenantId: string,
    courseId: string,
    lessonId: string,
  ): Promise<void> {
    try {
      await this.aiRepository.deleteChunksByLesson(tenantId, courseId, lessonId);
    } catch (error) {
      this.logger.warn(
        `Non-blocking chunk cleanup failed for lesson ${lessonId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async indexCourse(
    tenantId: string,
    courseId: string,
    options?: { throwIfMissing?: boolean },
  ): Promise<CourseIndexResult> {
    const course = await this.courseRepository.findByIdLean(tenantId, courseId);
    if (!course) {
      if (options?.throwIfMissing) {
        throw new NotFoundException('Course not found');
      }
      return {
        courseId,
        lessonsProcessed: 0,
        chunksStored: 0,
        embeddingsGenerated: false,
      };
    }

    let totalChunks = 0;
    let anyEmbeddings = false;
    let embeddingModel: string | undefined;

    const overviewRaw = [
      course.title ? `Course: ${course.title}` : '',
      course.subtitle ? String(course.subtitle) : '',
      course.description ? String(course.description) : '',
      Array.isArray(course.tags) && course.tags.length > 0
        ? `Topics: ${course.tags.join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('. ');

    const overviewChunks = chunkText(overviewRaw);
    if (overviewChunks.length > 0) {
      const { vectors, model } = await this.generateVectorsSafe(
        tenantId,
        overviewChunks,
      );
      if (vectors.length === overviewChunks.length && vectors[0]?.length) {
        anyEmbeddings = true;
        embeddingModel = model;
      }

      const docs: Array<Partial<KnowledgeChunk>> = overviewChunks.map(
        (slice, idx) => ({
          tenant_id: new Types.ObjectId(tenantId),
          course_id: new Types.ObjectId(courseId),
          lesson_id: new Types.ObjectId(courseId),
          lesson_title: `${course.title || 'Course'} Overview`,
          source_type: KnowledgeSourceType.COURSE_OVERVIEW,
          chunk_index: idx,
          content: slice,
          tokens_estimate: Math.max(1, Math.ceil(slice.length / 4)),
          embedding: vectors[idx] || [],
          embedding_model: vectors[idx]?.length ? model : undefined,
        }),
      );

      await this.aiRepository.replaceSourceChunks(
        tenantId,
        courseId,
        courseId,
        docs,
      );
      totalChunks += docs.length;
    } else {
      await this.aiRepository.deleteChunksByLesson(tenantId, courseId, courseId);
    }

    const lessons = await this.courseRepository.findAllLessonsByCourse(
      tenantId,
      courseId,
    );

    for (const lesson of lessons) {
      const res = await this.indexLesson(tenantId, courseId, lesson as any);
      totalChunks += res.chunksStored;
      if (res.embeddingsGenerated) {
        anyEmbeddings = true;
        embeddingModel = res.embeddingModel || embeddingModel;
      }
    }

    return {
      courseId,
      lessonsProcessed: lessons.length,
      chunksStored: totalChunks,
      embeddingsGenerated: anyEmbeddings,
      embeddingModel,
    };
  }

  async getCourseIndexStatus(tenantId: string, courseId: string) {
    const course = await this.courseRepository.findByIdLean(tenantId, courseId);
    if (!course) {
      throw new NotFoundException('Course not found');
    }
    const chunkCount = await this.aiRepository.countChunksByCourse(
      tenantId,
      courseId,
    );
    return {
      courseId,
      chunkCount,
      indexed: chunkCount > 0,
    };
  }
}
