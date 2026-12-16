import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  AiOperationType,
  AiProviderId,
  EnrollmentStatus,
  KnowledgeSourceType,
  LessonType,
  Permission,
  TenantRole,
} from '@openlms/types';
import { AiIndexerService } from '../service/ai-indexer.service';
import { AiTutorService } from '../service/ai-tutor.service';
import { MongoHybridVectorStore } from './mongo-hybrid-vector-store';
import {
  chunkText,
  cosineSimilarity,
  extractLessonTextSegments,
} from './text-chunker';

describe('RAG Chunking, Vector Store Isolation & AI Study Tutor', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const enrolledCourseId = new Types.ObjectId().toHexString();
  const otherCourseId = new Types.ObjectId().toHexString();
  const lessonOneId = new Types.ObjectId().toHexString();
  const lessonTwoId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();

  it('extracts markdown, transcript, and document segments and splits overlapping chunks', () => {
    const segments = extractLessonTextSegments({
      title: 'Vector Databases',
      type: LessonType.ARTICLE,
      content: {
        markdown: '## Embeddings\nVectors represent semantic meaning in high dimensions.',
        transcript: 'Spoken explanation of cosine similarity and hybrid retrieval.',
      },
    });

    expect(segments).toHaveLength(2);
    expect(segments[0].sourceType).toBe(KnowledgeSourceType.ARTICLE);
    expect(segments[1].sourceType).toBe(KnowledgeSourceType.TRANSCRIPT);

    const richSegments = extractLessonTextSegments({
      title: 'Absorption Pricing',
      type: LessonType.RICH,
      content: {
        summary: 'Understanding full-cost allocation vs contribution margin.',
        blocks: [
          { kind: 'heading', title: '4.2 Pricing Methods' },
          { kind: 'callout', tone: 'info', body: 'Click Play to inspect margin calculation.' },
          { kind: 'video', transcript: 'Overhead allocation spreads fixed costs across units.' },
          {
            kind: 'coding',
            title: 'Margin Function',
            language: 'javascript',
            promptMarkdown: 'Compute unit contribution margin.',
          },
        ],
      },
    });
    expect(richSegments.some((s) => s.sourceType === KnowledgeSourceType.TRANSCRIPT)).toBe(true);
    expect(richSegments.some((s) => s.sourceType === KnowledgeSourceType.ASSIGNMENT)).toBe(true);
    expect(richSegments.some((s) => s.sourceType === KnowledgeSourceType.ARTICLE)).toBe(true);

    const longText = Array.from({ length: 45 }, (_, i) => `Sentence ${i + 1} explains tenant isolation cleanly.`).join(' ');
    const slices = chunkText(longText, 300, 60);
    expect(slices.length).toBeGreaterThan(2);
    expect(slices.every((s) => s.length <= 320)).toBe(true);
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
  });

  it('enforces strict course enrollment pre-filtering in MongoHybridVectorStore', async () => {
    const aiRepository = {
      findChunksByEnrolledCourses: jest.fn().mockResolvedValue([
        {
          _id: new Types.ObjectId(),
          tenant_id: new Types.ObjectId(tenantId),
          course_id: new Types.ObjectId(enrolledCourseId),
          lesson_id: new Types.ObjectId(lessonOneId),
          lesson_title: 'Tenant Isolation',
          source_type: KnowledgeSourceType.ARTICLE,
          content: 'Every MongoDB query includes tenant_id and course_id scoping.',
          embedding: [0.9, 0.1],
        },
        {
          _id: new Types.ObjectId(),
          tenant_id: new Types.ObjectId(tenantId),
          course_id: new Types.ObjectId(enrolledCourseId),
          lesson_id: new Types.ObjectId(lessonTwoId),
          lesson_title: 'Deployment',
          source_type: KnowledgeSourceType.TRANSCRIPT,
          content: 'Docker builds run via pnpm filters.',
          embedding: [0.1, 0.9],
        },
      ]),
    } as any;

    const vectorStore = new MongoHybridVectorStore(aiRepository);

    // Unenrolled targetCourseId returns zero chunks without hitting repository
    const blocked = await vectorStore.searchChunks({
      tenantId,
      allowedCourseIds: [enrolledCourseId],
      targetCourseId: otherCourseId,
      queryText: 'tenant isolation',
    });
    expect(blocked).toEqual([]);
    expect(aiRepository.findChunksByEnrolledCourses).not.toHaveBeenCalled();

    // Enrolled targetCourseId ranks vector + lexical + current lesson match highest
    const matches = await vectorStore.searchChunks({
      tenantId,
      allowedCourseIds: [enrolledCourseId],
      targetCourseId: enrolledCourseId,
      currentLessonId: lessonOneId,
      queryText: 'tenant isolation mongodb',
      queryEmbedding: [0.95, 0.05],
      limit: 3,
    });

    expect(aiRepository.findChunksByEnrolledCourses).toHaveBeenCalledWith(
      tenantId,
      [enrolledCourseId],
    );
    expect(matches[0].lessonId).toBe(lessonOneId);
    expect(matches[0].score).toBeGreaterThan(matches[1]?.score || 0);
  });

  it('indexes lesson segments and generates embeddings when active provider supports them', async () => {
    const aiRepository = {
      replaceSourceChunks: jest.fn().mockResolvedValue([]),
      deleteChunksByLesson: jest.fn().mockResolvedValue(0),
    } as any;
    const courseRepository = {} as any;
    const aiConfigService = {
      getStoredConfigCached: jest.fn().mockResolvedValue({
        enabled: true,
        active_provider: AiProviderId.GEMINI,
        providers: [
          {
            provider: AiProviderId.GEMINI,
            encrypted_api_key: 'enc',
            embedding_model: 'text-embedding-004',
            enabled: true,
          },
        ],
      }),
      getPlatformFallbackKey: jest.fn(),
    } as any;
    const embedTexts = jest.fn().mockResolvedValue({
      vectors: [[0.5, 0.5]],
      model: 'text-embedding-004',
      totalTokens: 12,
    });
    const registry = {
      getAdapter: jest.fn().mockReturnValue({
        descriptor: {
          providerId: AiProviderId.GEMINI,
          supportsEmbeddings: true,
          defaultEmbeddingModel: 'text-embedding-004',
        },
        embedTexts,
      }),
    } as any;
    const cryptoService = {
      decryptString: jest.fn().mockReturnValue('gemini-test-key'),
    } as any;

    const indexer = new AiIndexerService(
      aiRepository,
      courseRepository,
      aiConfigService,
      registry,
      cryptoService,
    );

    const res = await indexer.indexLesson(tenantId, enrolledCourseId, {
      _id: lessonOneId,
      title: 'Intro to RAG',
      type: LessonType.ARTICLE,
      content: {
        markdown: 'RAG grounds answers using indexed lesson chunks.',
      },
    });

    expect(res.chunksStored).toBe(1);
    expect(res.embeddingsGenerated).toBe(true);
    expect(embedTexts).toHaveBeenCalledTimes(1);
    expect(aiRepository.replaceSourceChunks).toHaveBeenCalledWith(
      tenantId,
      enrolledCourseId,
      lessonOneId,
      expect.arrayContaining([
        expect.objectContaining({
          lesson_title: 'Intro to RAG',
          embedding: [0.5, 0.5],
          embedding_model: 'text-embedding-004',
        }),
      ]),
    );
  });

  it('blocks unenrolled learners and returns cited tutor responses for enrolled learners', async () => {
    const quotaService = {
      assertAllowedAndResolve: jest.fn().mockResolvedValue({
        provider: AiProviderId.OPENAI,
        model: 'gpt-4o-mini',
        apiKey: 'sk-test',
      }),
      recordUsage: jest.fn().mockResolvedValue(undefined),
    } as any;

    const generateStructured = jest.fn().mockResolvedValue({
      data: {
        answer: 'Tenant isolation puts tenant_id on every query [0].',
        citedIndexes: [0],
      },
      rawText: '{}',
      model: 'gpt-4o-mini',
      usage: { promptTokens: 80, completionTokens: 25, totalTokens: 105 },
    });

    const registry = {
      getAdapter: jest.fn().mockReturnValue({
        generateStructured,
      }),
    } as any;

    const aiRepository = {
      countChunksByCourse: jest.fn().mockResolvedValue(2),
    } as any;

    const aiIndexerService = {
      indexCourse: jest.fn(),
      embedQuery: jest.fn().mockResolvedValue([0.8, 0.2]),
    } as any;

    const enrollmentRepository = {
      findActiveEnrollment: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({
        _id: new Types.ObjectId(),
        status: EnrollmentStatus.ACTIVE,
      }),
      findUserEnrollmentsWithCourse: jest.fn().mockResolvedValue([
        { status: EnrollmentStatus.ACTIVE, course_id: enrolledCourseId },
      ]),
    } as any;

    const courseRepository = {
      findByIdLean: jest.fn(),
    } as any;

    const vectorStore = {
      searchChunks: jest.fn().mockResolvedValue([
        {
          chunkId: 'chunk-1',
          tenantId,
          courseId: enrolledCourseId,
          lessonId: lessonOneId,
          lessonTitle: 'Tenant Isolation',
          sourceType: KnowledgeSourceType.ARTICLE,
          content: 'Every database query filters by tenant_id first.',
          score: 0.91,
        },
      ]),
    } as any;

    const tutorService = new AiTutorService(
      quotaService,
      registry,
      aiRepository,
      aiIndexerService,
      enrollmentRepository,
      courseRepository,
      vectorStore,
    );

    const learnerActor = {
      userId,
      email: 'student@example.com',
      tenantId,
      isSuperAdmin: false,
      roles: [TenantRole.LEARNER],
      permissions: [Permission.COURSE_READ, Permission.ENROLLMENT_READ, Permission.AI_USE],
    };

    // Unenrolled learner is blocked cleanly
    await expect(
      tutorService.askTutor(tenantId, learnerActor, {
        courseId: otherCourseId,
        question: 'How does tenant isolation work?',
        history: [],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Enrolled learner receives grounded answer + clickable citation + usage tracking
    const answer = await tutorService.askTutor(tenantId, learnerActor, {
      courseId: enrolledCourseId,
      lessonId: lessonOneId,
      question: 'How does tenant isolation work?',
      history: [],
    });

    expect(answer.answer).toContain('tenant_id');
    expect(answer.citations).toHaveLength(1);
    expect(answer.citations[0]).toMatchObject({
      lessonId: lessonOneId,
      lessonTitle: 'Tenant Isolation',
      sourceType: KnowledgeSourceType.ARTICLE,
    });
    expect(vectorStore.searchChunks).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        allowedCourseIds: [enrolledCourseId],
        targetCourseId: enrolledCourseId,
      }),
    );
    expect(quotaService.recordUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: AiOperationType.TUTOR_ASK,
        totalTokens: 105,
        status: 'success',
      }),
    );
  });

  it('falls back to plain text response with top citations when provider returns non-JSON prose', async () => {
    const quotaService = {
      assertAllowedAndResolve: jest.fn().mockResolvedValue({
        provider: AiProviderId.OPENAI_COMPATIBLE,
        model: 'qwen-27b',
        apiKey: 'sk-compat',
        baseUrl: 'https://ai.example.com/v1',
      }),
      recordUsage: jest.fn().mockResolvedValue(undefined),
    } as any;

    const generateStructured = jest
      .fn()
      .mockRejectedValue(
        new BadRequestException('AI provider returned non-JSON output'),
      );
    const generateText = jest.fn().mockResolvedValue({
      text: '<think>Internal thought</think>\nEvery database query scopes by tenant_id first.',
      model: 'qwen-27b',
      usage: { promptTokens: 50, completionTokens: 20, totalTokens: 70 },
    });

    const registry = {
      getAdapter: jest.fn().mockReturnValue({
        generateStructured,
        generateText,
      }),
    } as any;

    const tutorService = new AiTutorService(
      quotaService,
      registry,
      { countChunksByCourse: jest.fn().mockResolvedValue(1) } as any,
      {
        indexCourse: jest.fn(),
        embedQuery: jest.fn().mockResolvedValue(undefined),
      } as any,
      {
        findActiveEnrollment: jest
          .fn()
          .mockResolvedValue({ _id: new Types.ObjectId(), status: EnrollmentStatus.ACTIVE }),
        findUserEnrollmentsWithCourse: jest
          .fn()
          .mockResolvedValue([{ status: EnrollmentStatus.ACTIVE, course_id: enrolledCourseId }]),
      } as any,
      { findByIdLean: jest.fn() } as any,
      {
        searchChunks: jest.fn().mockResolvedValue([
          {
            chunkId: 'chunk-1',
            tenantId,
            courseId: enrolledCourseId,
            lessonId: lessonOneId,
            lessonTitle: 'Tenant Isolation',
            sourceType: KnowledgeSourceType.ARTICLE,
            content: 'Every database query filters by tenant_id first.',
            score: 0.91,
          },
        ]),
      } as any,
    );

    const answer = await tutorService.askTutor(
      tenantId,
      {
        userId,
        email: 'student@example.com',
        tenantId,
        isSuperAdmin: false,
        roles: [TenantRole.LEARNER],
        permissions: [Permission.AI_USE],
      },
      {
        courseId: enrolledCourseId,
        question: 'How does tenant isolation work?',
        history: [],
      },
    );

    expect(generateText).toHaveBeenCalledTimes(1);
    expect(answer.answer).toBe(
      'Every database query scopes by tenant_id first.',
    );
    expect(answer.citations).toHaveLength(1);
    expect(answer.citations[0].lessonId).toBe(lessonOneId);
  });

  it('falls back to secondary embedding provider and caches unsupported endpoint errors', async () => {
    const compatEmbed = jest
      .fn()
      .mockRejectedValue(new Error("property 'input' is unsupported"));
    const geminiEmbed = jest.fn().mockResolvedValue({
      vectors: [[0.2, 0.8]],
      model: 'text-embedding-004',
      totalTokens: 5,
    });

    const aiConfigService = {
      getStoredConfigCached: jest.fn().mockResolvedValue({
        enabled: true,
        active_provider: AiProviderId.OPENAI_COMPATIBLE,
        providers: [
          {
            provider: AiProviderId.OPENAI_COMPATIBLE,
            encrypted_api_key: 'enc-compat',
            base_url: 'https://ai.thecoder.in/v1',
            enabled: true,
          },
          {
            provider: AiProviderId.GEMINI,
            encrypted_api_key: 'enc-gem',
            enabled: true,
          },
        ],
      }),
      getPlatformFallbackKey: jest.fn(),
    } as any;

    const registry = {
      getAdapter: jest.fn((provider: AiProviderId) =>
        provider === AiProviderId.OPENAI_COMPATIBLE
          ? {
              descriptor: {
                providerId: AiProviderId.OPENAI_COMPATIBLE,
                supportsEmbeddings: true,
                defaultEmbeddingModel: 'nomic-embed-text',
              },
              embedTexts: compatEmbed,
            }
          : {
              descriptor: {
                providerId: AiProviderId.GEMINI,
                supportsEmbeddings: true,
                defaultEmbeddingModel: 'text-embedding-004',
              },
              embedTexts: geminiEmbed,
            },
      ),
    } as any;

    const indexer = new AiIndexerService(
      {} as any,
      {} as any,
      aiConfigService,
      registry,
      { decryptString: jest.fn().mockReturnValue('key') } as any,
    );

    const first = await indexer.embedQuery(tenantId, 'first query');
    expect(first).toEqual([0.2, 0.8]);
    expect(compatEmbed).toHaveBeenCalledTimes(1);
    expect(geminiEmbed).toHaveBeenCalledTimes(1);

    // Second call skips already-flagged unsupported OpenAI-compatible embeddings endpoint
    const second = await indexer.embedQuery(tenantId, 'second query');
    expect(second).toEqual([0.2, 0.8]);
    expect(compatEmbed).toHaveBeenCalledTimes(1);
    expect(geminiEmbed).toHaveBeenCalledTimes(2);
  });
});
