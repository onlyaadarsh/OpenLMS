import {
  BadRequestException,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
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
});
