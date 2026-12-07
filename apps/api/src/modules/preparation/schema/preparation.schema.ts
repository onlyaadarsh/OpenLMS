import { Prop, Schema } from '@nestjs/mongoose';
import mongoose from 'mongoose';
import {
  DifficultyLevel,
  PracticePart,
  PracticeType,
} from 'src/types/preparation/preparation.enumType';

@Schema()
export class Preparation {
  @Prop({
    required: true,
    minlength: [3, 'question should be more then 3 char'],
  })
  question: string;

  @Prop({ minlength: [500, 'description not more then 500 char'] })
  description: string;

  @Prop()
  answer: string;

  @Prop()
  url: string;

  @Prop({ enum: PracticePart })
  practicePart: PracticePart;

  @Prop({ enum: PracticeType })
  type: PracticeType;

  @Prop()
  paid: boolean;

  @Prop()
  status: string;

  @Prop()
  active: boolean;

  @Prop()
  deleted: boolean;

  @Prop()
  hintAvailable: boolean;

  @Prop({ type: [String] })
  hint: string[];

  @Prop({ enum: DifficultyLevel })
  difficultyLevel: DifficultyLevel;

  @Prop()
  companyAsk: string[];

  @Prop({ type: mongoose.Schema.Types.ObjectId })
  referenceId: string;

  @Prop({ enum: ['Course', 'Chapter'] })
  entityType: string;
}
