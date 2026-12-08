import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { KnowledgeSourceType } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type KnowledgeChunkDocument = HydratedDocument<KnowledgeChunk>;

@Schema({ timestamps: true, collection: 'knowledge_chunks' })
export class KnowledgeChunk {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course', required: true, index: true })
  course_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'CourseModuleRecord' })
  module_id?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  lesson_id: Types.ObjectId;

  @Prop({ type: String, required: true })
  lesson_title: string;

  @Prop({
    type: String,
    enum: Object.values(KnowledgeSourceType),
    required: true,
  })
  source_type: KnowledgeSourceType;

  @Prop({ type: Number, required: true, default: 0 })
  chunk_index: number;

  @Prop({ type: String, required: true })
  content: string;

  @Prop({ type: Number, default: 0 })
  tokens_estimate: number;

  @Prop({ type: [Number], default: [] })
  embedding: number[];

  @Prop({ type: String })
  embedding_model?: string;
}

export const KnowledgeChunkSchema = SchemaFactory.createForClass(KnowledgeChunk);

KnowledgeChunkSchema.index({ tenant_id: 1, course_id: 1, lesson_id: 1 });
KnowledgeChunkSchema.index({
  tenant_id: 1,
  course_id: 1,
  content: 'text',
  lesson_title: 'text',
});
KnowledgeChunkSchema.plugin(tenantScopePlugin);
