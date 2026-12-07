import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Creator extends Document {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  user_id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  display_name: string;

  @Prop({ type: String, trim: true })
  bio?: string;

  @Prop({ type: String, trim: true })
  avatar_url?: string;

  @Prop({ type: [String], default: [] })
  social_links: string[];

  @Prop({ type: Boolean, default: false })
  is_verified: boolean;

  @Prop({
    type: String,
    default: 'individual',
    enum: ['individual', 'organization'],
  })
  account_type: string;

  // For platform expansion (like giving dedicated subdomains to big creators)
  @Prop({ type: String, trim: true, sparse: true, unique: true })
  custom_domain?: string;

  // Useful for analytics or filtering
  @Prop({ type: Number, default: 0 })
  total_courses: number;
}

export const CreatorSchema = SchemaFactory.createForClass(Creator);

// Optional compound index (helpful for admin dashboard queries)
CreatorSchema.index({ is_verified: 1, account_type: 1 });
