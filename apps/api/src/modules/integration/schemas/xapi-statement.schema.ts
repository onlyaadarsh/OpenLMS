import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type XapiStatementDocument = HydratedDocument<XapiStatement>;

@Schema({ timestamps: true, collection: 'xapi_statements' })
export class XapiStatement {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true })
  statement_id: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  user_id?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course' })
  course_id?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Lesson' })
  lesson_id?: Types.ObjectId;

  @Prop({ type: String, required: true })
  actor_label: string;

  @Prop({ type: String, required: true })
  verb_id: string;

  @Prop({ type: String })
  verb_label?: string;

  @Prop({ type: String, required: true })
  object_id: string;

  @Prop({ type: Object })
  result?: Record<string, any>;

  @Prop({ type: Object })
  raw_statement: Record<string, any>;
}

export const XapiStatementSchema = SchemaFactory.createForClass(XapiStatement);

XapiStatementSchema.index({ tenant_id: 1, createdAt: -1 });
XapiStatementSchema.plugin(tenantScopePlugin);
