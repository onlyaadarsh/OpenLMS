import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CourseModule } from 'src/modules/course/course.module';
import { EnrollmentModule } from 'src/modules/enrollment/enrollment.module';
import { PaymentModule } from 'src/modules/payment/payment.module';
import { TenantModule } from 'src/modules/tenant/tenant.module';
import { AnthropicAdapter } from './adapters/anthropic.adapter';
import { AiProviderRegistry } from './adapters/ai-provider.registry';
import { GeminiAdapter } from './adapters/gemini.adapter';
import {
  OpenAiAdapter,
  OpenAiCompatibleAdapter,
  XaiAdapter,
} from './adapters/openai.adapter';
import { AiController } from './ai.controller';
import { MongoHybridVectorStore } from './rag/mongo-hybrid-vector-store';
import { VectorStoreAdapter } from './rag/vector-store.interface';
import { AiRepository } from './repository/ai.repository';
import { AiConfig, AiConfigSchema } from './schemas/ai-config.schema';
import { AiUsageLog, AiUsageLogSchema } from './schemas/ai-usage-log.schema';
import {
  KnowledgeChunk,
  KnowledgeChunkSchema,
} from './schemas/knowledge-chunk.schema';
import { AiConfigService } from './service/ai-config.service';
import { AiCopilotService } from './service/ai-copilot.service';
import { AiIndexerService } from './service/ai-indexer.service';
import { AiQuotaService } from './service/ai-quota.service';
import { AiTutorService } from './service/ai-tutor.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AiConfig.name, schema: AiConfigSchema },
      { name: AiUsageLog.name, schema: AiUsageLogSchema },
      { name: KnowledgeChunk.name, schema: KnowledgeChunkSchema },
    ]),
    forwardRef(() => PaymentModule),
    forwardRef(() => CourseModule),
    forwardRef(() => EnrollmentModule),
    TenantModule,
  ],
  controllers: [AiController],
  providers: [
    GeminiAdapter,
    OpenAiAdapter,
    AnthropicAdapter,
    XaiAdapter,
    OpenAiCompatibleAdapter,
    AiProviderRegistry,
    AiRepository,
    MongoHybridVectorStore,
    {
      provide: VectorStoreAdapter,
      useExisting: MongoHybridVectorStore,
    },
    AiConfigService,
    AiQuotaService,
    AiCopilotService,
    AiIndexerService,
    AiTutorService,
  ],
  exports: [
    AiProviderRegistry,
    AiConfigService,
    AiQuotaService,
    AiCopilotService,
    AiIndexerService,
    AiTutorService,
    AiRepository,
  ],
})
export class AiModule {}
