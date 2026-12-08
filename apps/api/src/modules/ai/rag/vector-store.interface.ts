import type { KnowledgeSourceType } from '@openlms/types';

export interface VectorSearchQuery {
  tenantId: string;
  allowedCourseIds: string[];
  targetCourseId?: string;
  currentLessonId?: string;
  queryText: string;
  queryEmbedding?: number[];
  limit?: number;
}

export interface VectorSearchMatch {
  chunkId: string;
  tenantId: string;
  courseId: string;
  moduleId?: string;
  lessonId: string;
  lessonTitle: string;
  sourceType: KnowledgeSourceType;
  content: string;
  score: number;
}

export interface VectorStoreAdapter {
  searchChunks(query: VectorSearchQuery): Promise<VectorSearchMatch[]>;
}

export const VectorStoreAdapter = 'VectorStoreAdapter';
