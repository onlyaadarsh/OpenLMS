import {
  BadRequestException,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { AiRepository } from './repository/ai.repository';
import {
  AiProviderId,
  GeneratedCourseOutlineSchema,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { AnthropicAdapter } from './adapters/anthropic.adapter';
import { AiProviderRegistry } from './adapters/ai-provider.registry';
import { GeminiAdapter } from './adapters/gemini.adapter';
import {
  OpenAiAdapter,
  OpenAiCompatibleAdapter,
  XaiAdapter,
} from './adapters/openai.adapter';
import { AiConfigService } from './service/ai-config.service';
import { AiCopilotService } from './service/ai-copilot.service';
import { AiQuotaService } from './service/ai-quota.service';

describe('AI Gateway, Adapters, Quotas & Copilot Service', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();

  let cacheService: CacheService;
  let cryptoService: CredentialEncryptionService;
  let registry: AiProviderRegistry;

  beforeEach(async () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = 'unit-test-ai-byok-secret-32byte!';
    cacheService = new CacheService();
    await cacheService.onModuleInit();
    cryptoService = new CredentialEncryptionService();
    registry = new AiProviderRegistry(
      new GeminiAdapter(),
      new OpenAiAdapter(),
      new AnthropicAdapter(),
      new XaiAdapter(),
      new OpenAiCompatibleAdapter(),
    );
  });

  it('calls Gemini structured endpoint cleanly and blocks SSRF on OpenAI-compatible URLs', async () => {
    const gemini = registry.getAdapter(AiProviderId.GEMINI);
    const compat = registry.getAdapter(AiProviderId.OPENAI_COMPATIBLE);
    const anthropic = registry.getAdapter(AiProviderId.ANTHROPIC);

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: '```json\n{"title":"Hospitality Ops","subtitle":"Lead teams","description":"Core hospitality management","category":"Business","tags":["service"],"modules":[{"title":"Foundations","description":"Basics","learningObjectives":["Lead shifts"],"lessons":[{"title":"Shift Handover","type":"article","summary":"Checklist review","durationMinutes":10}]}]}\n```',
                },
              ],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 120,
          candidatesTokenCount: 280,
          totalTokenCount: 400,
        },
      }),
    });

    const originalFetch = global.fetch;
    global.fetch = fetchMock as any;

    try {
      const res = await gemini.generateStructured({
        prompt: 'Create hospitality course',
        apiKey: 'gemini-secret-key',
        schema: GeneratedCourseOutlineSchema,
      });

      expect(res.data.title).toBe('Hospitality Ops');
      expect(res.data.modules[0].lessons[0].title).toBe('Shift Handover');
      expect(res.usage.totalTokens).toBe(400);
      expect(fetchMock.mock.calls[0][1].headers['x-goog-api-key']).toBe(
        'gemini-secret-key',
      );

      await expect(
        compat.generateText({
          prompt: 'hi',
          apiKey: '',
          baseUrl: 'http://169.254.169.254/v1',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        anthropic.embedTexts({
          texts: ['hello'],
          apiKey: 'sk-ant',
        }),
      ).rejects.toThrow(BadRequestException);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('encrypts BYOK keys, masks suffixes, enforces rate/token quotas, and logs Copilot course drafts', async () => {
    let storedConfig: any = null;
    let monthlyTokens = 0;

    const aiRepoMock: any = {
      findConfigByTenant: jest.fn(async () => storedConfig),
      upsertConfig: jest.fn(async (_tId: string, payload: any) => {
        storedConfig = payload;
        return storedConfig;
      }),
      sumMonthlyTokensByTenant: jest.fn(async () => monthlyTokens),
      createUsageLog: jest.fn(async (payload: any) => {
        monthlyTokens += Number(payload.total_tokens || 0);
        return payload;
      }),
      listRecentUsageLogs: jest.fn(async () => []),
    };

    const tenantRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: new Types.ObjectId(tenantId),
        settings: { enableAi: false },
      })),
    };

    const configService = new AiConfigService(
      aiRepoMock,
      registry,
      cryptoService,
      cacheService,
      new ConfigService(),
    );

    const quotaService = new AiQuotaService(
      configService,
      aiRepoMock,
      tenantRepoMock,
      registry,
      cryptoService,
      cacheService,
    );

    // Disabled initially
    await expect(quotaService.assertAllowedAndResolve(tenantId)).rejects.toThrow(
      ForbiddenException,
    );

    const saved = await configService.upsertConfig(tenantId, {
      enabled: true,
      activeProvider: AiProviderId.OPENAI,
      monthlyTokenLimit: 1000,
      rateLimitPerMinute: 2,
      providers: [
        {
          provider: AiProviderId.OPENAI,
          displayLabel: 'OpenAI',
          model: 'gpt-4o-mini',
          enabled: true,
          apiKey: 'sk-proj-test-byok-9876',
        },
      ],
    });

    expect(saved.providers[0].maskedApiKey).toBe('••••9876');
    expect(storedConfig.providers[0].encrypted_api_key).not.toContain('9876');

    const courseServiceMock: any = {
      createCourse: jest.fn(async () => ({
        _id: new Types.ObjectId(),
        slug: 'culinary-craft',
      })),
      addModule: jest.fn(async () => ({ _id: new Types.ObjectId() })),
      addLesson: jest.fn(async () => ({ _id: new Types.ObjectId() })),
    };

    const copilot = new AiCopilotService(
      quotaService,
      registry,
      aiRepoMock,
      courseServiceMock,
    );

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: 'Culinary Craft',
                subtitle: 'Modern kitchen techniques',
                description: 'Hands-on culinary fundamentals.',
                category: 'Culinary Arts',
                tags: ['culinary'],
                modules: [
                  {
                    title: 'Knife Skills',
                    description: 'Precision prep',
                    learningObjectives: ['Grip safely'],
                    lessons: [
                      {
                        title: 'Julienne & Brunoise',
                        type: 'article',
                        summary: 'Classic French cuts.',
                        durationMinutes: 12,
                      },
                    ],
                  },
                ],
              }),
            },
          },
        ],
        usage: {
          prompt_tokens: 150,
          completion_tokens: 450,
          total_tokens: 600,
        },
      }),
    });

    const originalFetch = global.fetch;
    global.fetch = fetchMock as any;

    try {
      const draftResult = await copilot.generateCourseOutline(tenantId, userId, {
        topic: 'Culinary Craft',
        audience: 'Aspiring chefs',
        domain: 'Culinary Arts',
        level: 'beginner',
        moduleCount: 1,
        lessonsPerModule: 1,
        saveAsDraft: true,
      });

      expect(draftResult.savedCourseSlug).toBe('culinary-craft');
      expect(courseServiceMock.createCourse).toHaveBeenCalledTimes(1);
      expect(courseServiceMock.addModule).toHaveBeenCalledTimes(1);
      expect(courseServiceMock.addLesson).toHaveBeenCalledTimes(1);
      expect(aiRepoMock.createUsageLog).toHaveBeenCalledTimes(1);

      // Second call succeeds (usage now reaches 1200 >= 1000 monthly quota)
      await copilot.generateCourseOutline(tenantId, userId, {
        topic: 'Pastry Basics',
        audience: 'Bakers',
        domain: 'Culinary Arts',
        level: 'beginner',
        moduleCount: 1,
        lessonsPerModule: 1,
        saveAsDraft: false,
      });

      // Third call exceeds per-minute rate limit (rateLimitPerMinute = 2)
      await expect(
        quotaService.assertAllowedAndResolve(tenantId),
      ).rejects.toThrow(HttpException);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('registers xAI (Grok) adapter and invokes api.x.ai with JSON structured outputs', async () => {
    const xai = registry.getAdapter(AiProviderId.XAI);
    expect(xai.descriptor.defaultModel).toBe('grok-3-mini');
    expect(xai.descriptor.supportsEmbeddings).toBe(false);

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: 'Grok Distributed Systems',
                subtitle: 'High-scale engineering',
                description: 'Deep dive into distributed consensus algorithms.',
                modules: [
                  {
                    title: 'Consensus Protocols',
                    description: 'Raft and Paxos',
                    lessons: [
                      {
                        title: 'Leader Election',
                        type: 'article',
                        summary: 'Understanding terms and votes.',
                        durationMinutes: 10,
                      },
                    ],
                  },
                ],
              }),
            },
          },
        ],
        usage: { prompt_tokens: 40, completion_tokens: 90, total_tokens: 130 },
      }),
    });

    const originalFetch = global.fetch;
    global.fetch = fetchMock as any;

    try {
      const res = await xai.generateStructured({
        apiKey: 'xai-secret-key',
        prompt: 'Create distributed systems course',
        schema: GeneratedCourseOutlineSchema,
      });

      expect(res.data.title).toBe('Grok Distributed Systems');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.x.ai/v1/chat/completions',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer xai-secret-key',
          }),
        }),
      );

      await expect(
        xai.embedTexts({ apiKey: 'xai-secret-key', texts: ['test'] }),
      ).rejects.toThrow(BadRequestException);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('strips reasoning <think> blocks and falls back when OpenAI-compatible endpoints reject response_format', async () => {
    const compat = registry.getAdapter(AiProviderId.OPENAI_COMPATIBLE);

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          error: { message: 'Unsupported parameter: response_format' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: `<think>Consider {invalid json braces} inside reasoning.</think>\nSure, here is the JSON:\n\`\`\`json\n${JSON.stringify({
                  title: 'Qwen Course',
                  subtitle: 'Practical AI',
                  description: 'Built via OpenAI-compatible inference.',
                  modules: [
                    {
                      title: 'Module 1',
                      description: 'Core concepts',
                      lessons: [
                        {
                          title: 'Lesson 1',
                          type: 'article',
                          summary: 'Intro',
                          durationMinutes: 8,
                        },
                      ],
                    },
                  ],
                })}\n\`\`\``,
              },
            },
          ],
          usage: { prompt_tokens: 30, completion_tokens: 60, total_tokens: 90 },
        }),
      });

    const originalFetch = global.fetch;
    global.fetch = fetchMock as any;

    try {
      const res = await compat.generateStructured({
        apiKey: 'sk-compat',
        baseUrl: 'https://ai.example.com/v1',
        model: 'qwen-27b',
        prompt: 'Create a course outline',
        schema: GeneratedCourseOutlineSchema,
      });

      expect(res.data.title).toBe('Qwen Course');
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Handles array content parts & surfaces explicit error when Groq returns only reasoning
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: [{ type: 'text', text: 'Part 1 ' }, { type: 'text', text: 'Part 2' }],
              },
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
      });
      const textRes = await compat.generateText({
        apiKey: 'sk-compat',
        baseUrl: 'https://ai.example.com/v1',
        model: 'qwen-27b',
        prompt: 'Hi',
      });
      expect(textRes.text).toBe('Part 1 Part 2');

      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              finish_reason: 'length',
              message: {
                content: '',
                reasoning: 'Thinking step 1...',
              },
            },
          ],
        }),
      });
      await expect(
        compat.generateText({
          apiKey: 'sk-compat',
          baseUrl: 'https://ai.example.com/v1',
          model: 'qwen-27b',
          prompt: 'Hi',
        }),
      ).rejects.toThrow(/reasoning without a final answer/i);

      // Parses SSE stream fallback even when server responds with text/event-stream to non-streaming call
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'text/event-stream' },
        text: async () =>
          'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\ndata: {"choices":[{"delta":{"content":"from SSE"}}]}\n\ndata: [DONE]\n',
      });
      const sseRes = await compat.generateText({
        apiKey: 'sk-compat',
        baseUrl: 'https://ai.example.com/v1',
        model: 'qwen-27b',
        prompt: 'Hi',
      });
      expect(sseRes.text).toBe('Hello from SSE');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('paginates AI invocation logs directly in MongoDB via skip, limit, and countDocuments', async () => {
    const lean = jest.fn().mockResolvedValue([{ _id: 'ai-log-11' }]);
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    const find = jest.fn().mockReturnValue({ sort });
    const countDocuments = jest.fn().mockResolvedValue(24);

    const repo = new AiRepository(
      {} as any,
      { find, countDocuments } as any,
      {} as any,
    );

    const result = await repo.listUsageLogsPaginated(tenantId, {
      page: 2,
      limit: 10,
    });

    expect(find).toHaveBeenCalledWith({
      tenant_id: new Types.ObjectId(tenantId),
    });
    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(skip).toHaveBeenCalledWith(10);
    expect(limit).toHaveBeenCalledWith(10);
    expect(countDocuments).toHaveBeenCalledWith({
      tenant_id: new Types.ObjectId(tenantId),
    });
    expect(result).toEqual({
      items: [{ _id: 'ai-log-11' }],
      total: 24,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
  });
});
