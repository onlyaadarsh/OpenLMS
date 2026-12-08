import { Injectable } from '@nestjs/common';
import { AiRepository } from '../repository/ai.repository';
import { cosineSimilarity, keywordOverlapScore } from './text-chunker';
import {
  VectorSearchMatch,
  VectorSearchQuery,
  VectorStoreAdapter,
} from './vector-store.interface';

@Injectable()
export class MongoHybridVectorStore implements VectorStoreAdapter {
  constructor(private readonly aiRepository: AiRepository) {}

  async searchChunks(query: VectorSearchQuery): Promise<VectorSearchMatch[]> {
    const effectiveCourseIds = query.targetCourseId
      ? query.allowedCourseIds.filter((id) => id === query.targetCourseId)
      : query.allowedCourseIds;

    if (effectiveCourseIds.length === 0) {
      return [];
    }

    const candidates = await this.aiRepository.findChunksByEnrolledCourses(
      query.tenantId,
      effectiveCourseIds,
    );

    const scored: VectorSearchMatch[] = candidates.map((doc) => {
      const lexical = keywordOverlapScore(
        query.queryText,
        `${doc.lesson_title} ${doc.content}`,
      );
      const vectorScore =
        query.queryEmbedding?.length &&
        Array.isArray(doc.embedding) &&
        doc.embedding.length === query.queryEmbedding.length
          ? Math.max(0, cosineSimilarity(query.queryEmbedding, doc.embedding))
          : 0;

      const currentLessonBoost =
        query.currentLessonId && String(doc.lesson_id) === query.currentLessonId
          ? 0.12
          : 0;

      const combinedScore =
        vectorScore > 0
          ? vectorScore * 0.65 + lexical * 0.35 + currentLessonBoost
          : lexical + currentLessonBoost;

      return {
        chunkId: String(doc._id),
        tenantId: String(doc.tenant_id),
        courseId: String(doc.course_id),
        moduleId: doc.module_id ? String(doc.module_id) : undefined,
        lessonId: String(doc.lesson_id),
        lessonTitle: doc.lesson_title,
        sourceType: doc.source_type,
        content: doc.content,
        score: Number(combinedScore.toFixed(4)),
      };
    });

    return scored
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, query.limit ?? 5);
  }
}
